import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUDGET_GENERATION_TIMEOUT_MS, BudgetEditorPanel, withBudgetDocumentRelation } from './budget-editor-panel';

const mockUpsertCaseBudget = vi.fn().mockResolvedValue({});
const mockCreateBudgetActionType = vi.fn(() => {
  budgetCatalogs.actionCodes = [...budgetCatalogs.actionCodes.filter((action) => action.code !== 'CUSTOM_PULIDO'), { code: 'CUSTOM_PULIDO', name: 'Pulido fino' }];
  return Promise.resolve({ code: 'CUSTOM_PULIDO', name: 'Pulido fino' });
});
const mockCreateCaseBudgetItem = vi.fn().mockResolvedValue({});
const mockGenerateCaseBudget = vi.fn().mockResolvedValue({ comparisonSnapshot: { importedPieceCount: 1 } });
const mockDecideParticularBudget = vi.fn().mockResolvedValue({});
const mockSyncPartsFromBudget = vi.fn().mockResolvedValue([]);
const mockSyncWorkshopReplacementParts = vi.fn().mockResolvedValue({ incorporated: 1, updated: 0, alreadyExisted: 0, unchanged: 0 });
const mockInvalidateQueries = vi.fn().mockResolvedValue({});
const requestJson = vi.fn().mockResolvedValue([]);
const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
const session = { user: { displayName: 'Taller' }, authorities: ['presupuesto.ver', 'presupuesto.catalogo.gestionar', 'proveedor.ver', 'documento.subir', 'documento.relacionar'] };
const budgetCatalogs = {
  taskCodes: [{ code: 'CHAPA', name: 'Chapa' }],
  damageLevelCodes: [{ code: 'LEVE', name: 'Leve' }, { code: 'GRAVE', name: 'Grave' }],
  partDecisionCodes: [{ code: 'DEBE_REEMPLAZARSE', name: 'Debe reemplazarse' }, { code: 'PUEDE_REPARARSE', name: 'Puede repararse' }, { code: 'A_VERIFICAR', name: 'A verificar' }],
  actionCodes: [{ code: 'REPARAR', name: 'Reparar' }, { code: 'REEMPLAZAR_Y_PINTAR', name: 'Reemplazar y pintar' }],
};
let catalogsReady = true;
let budgetDocuments = [];

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }) => ({ data: queryKey[0] === 'budget' && catalogsReady ? budgetCatalogs : (queryKey[2] === 'documents' ? budgetDocuments : []), isLoading: false }),
  useMutation: ({ mutationFn, onSuccess, onError, onSettled }) => {
    const [isPending, setIsPending] = useState(false);
    return {
      isPending,
      mutate: async (variables) => {
        setIsPending(true);
        try {
          const response = await mutationFn(variables);
          await onSuccess?.(response, variables);
        } catch (error) {
          await onError?.(error, variables);
        } finally {
          await onSettled?.();
          setIsPending(false);
        }
      },
    };
  },
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries, setQueryData: vi.fn() }),
}));

vi.mock('@/modules/cases/api/budget-api', () => ({
  upsertCaseBudget: (...args) => mockUpsertCaseBudget(...args),
  createCaseBudgetItem: (...args) => mockCreateCaseBudgetItem(...args),
  updateCaseBudgetItem: vi.fn(),
  closeCaseBudget: vi.fn(),
  generateCaseBudget: (...args) => mockGenerateCaseBudget(...args),
  decideParticularBudget: (...args) => mockDecideParticularBudget(...args),
}));
vi.mock('@/modules/cases/api/budget-catalogs-api', () => ({ getBudgetCatalogs: vi.fn(), createBudgetActionType: (...args) => mockCreateBudgetActionType(...args) }));
vi.mock('@/modules/cases/api/parts-api', () => ({ syncPartsFromBudget: (...args) => mockSyncPartsFromBudget(...args), syncWorkshopReplacementParts: (...args) => mockSyncWorkshopReplacementParts(...args) }));
vi.mock('@/modules/cases/components/provider-selector', () => ({ ProviderSelector: () => <input />, providerPayload: vi.fn() }));
vi.mock('@/modules/auth/providers/session-provider', () => ({ useSession: () => ({ session }) }));
vi.mock('@/shared/api/http-client', () => ({ requestJson: (...args) => requestJson(...args) }));
vi.mock('sonner', () => ({ toast }));

const validBudget = { items: [{ id: 1, visualOrder: 1, affectedPiece: 'Puerta', taskCode: 'CHAPA', damageLevelCode: 'LEVE', partDecisionCode: 'PUEDE_REPARARSE', actionCode: 'REPARAR', partValue: 0, laborAmount: 0, estimatedHours: 0, active: true }] };
const threeItemBudget = { items: ['Puerta', 'Capot', 'Guardabarros'].map((affectedPiece, index) => ({ ...validBudget.items[0], id: index + 1, visualOrder: index + 1, affectedPiece })) };
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const controlFor = (label) => screen.getByText(label).parentElement.querySelector('input, select');
const particularCaseDetail = { caseTypeCode: 'PARTICULAR', principalCustomerName: 'Juan', principalVehiclePlate: 'ABC123' };
const insuranceCaseDetail = { caseTypeCode: 'TODO_RIESGO', principalCustomerName: 'Juan', principalVehiclePlate: 'ABC123' };
const workshopCaseDetail = { caseTypeCode: 'RECLAMO_TERCEROS', principalCustomerName: 'Juan', principalVehiclePlate: 'ABC123' };
const lawyerCaseDetail = { caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO', principalCustomerName: 'Juan', principalVehiclePlate: 'ABC123' };

afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
    catalogsReady = true;
    budgetDocuments = [];
  budgetCatalogs.actionCodes = [{ code: 'REPARAR', name: 'Reparar' }, { code: 'REEMPLAZAR_Y_PINTAR', name: 'Reemplazar y pintar' }];
  budgetCatalogs.damageLevelCodes = [{ code: 'LEVE', name: 'Leve' }, { code: 'GRAVE', name: 'Grave' }];
  mockUpsertCaseBudget.mockClear();
  mockInvalidateQueries.mockClear();
  mockCreateBudgetActionType.mockReset();
  mockCreateBudgetActionType.mockImplementation(() => {
    budgetCatalogs.actionCodes = [...budgetCatalogs.actionCodes.filter((action) => action.code !== 'CUSTOM_PULIDO'), { code: 'CUSTOM_PULIDO', name: 'Pulido fino' }];
    return Promise.resolve({ code: 'CUSTOM_PULIDO', name: 'Pulido fino' });
  });
  mockGenerateCaseBudget.mockReset();
  mockGenerateCaseBudget.mockResolvedValue({ comparisonSnapshot: { importedPieceCount: 1 } });
  mockDecideParticularBudget.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  toast.message.mockClear();
  requestJson.mockReset();
  requestJson.mockResolvedValue([]);
});

describe('BudgetEditorPanel comparison tabs', () => {
  it('creates one pending obligation when a closed Particular budget is partially accepted', async () => {
    render(<BudgetEditorPanel caseId="42" budget={{ ...validBudget, reportStatusCode: 'CERRADO', currentVersion: 3, totalQuoted: 100000 }} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar y pasar a Pagos' }));
    fireEvent.change(screen.getByLabelText('Alcance'), { target: { value: 'PARCIAL' } });
    fireEvent.change(screen.getByLabelText('Importe acordado'), { target: { value: '75000' } });
    fireEvent.change(screen.getByLabelText(/Observación de la aceptación parcial/), { target: { value: 'Cliente completa el saldo luego.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y pasar a Pagos' }));

    await waitFor(() => expect(mockDecideParticularBudget).toHaveBeenCalledWith('42', expect.objectContaining({ expectedBudgetVersion: 3, decisionCode: 'ACEPTADO', acceptanceTypeCode: 'PARCIAL', agreedAmount: 75000, observation: 'Cliente completa el saldo luego.' }), expect.stringMatching(UUID_V4)));
  });

  it('requires an explicit action and damage level, then preserves the selected values after reopening', async () => {
    const view = render(<BudgetEditorPanel caseId="42" caseDetail={particularCaseDetail} workshopInfo={{}} />);
    const action = screen.getByRole('combobox', { name: /Acción para/ });
    const damage = screen.getByRole('combobox', { name: /Nivel de daño para/ });

    expect(action).toHaveValue('');
    expect(damage).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Seleccioná una acción' })).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Seleccioná un nivel de daño' })).toHaveValue('');

    fireEvent.change(screen.getByPlaceholderText('Ej: Guardabarros del. der.'), { target: { value: 'Puerta' } });
    fireEvent.change(action, { target: { value: 'REPARAR' } });
    fireEvent.change(damage, { target: { value: 'GRAVE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(mockUpsertCaseBudget).toHaveBeenCalledWith('42', expect.objectContaining({
      items: [expect.objectContaining({ affectedPiece: 'Puerta', actionCode: 'REPARAR', damageLevelCode: 'GRAVE' })],
    })));

    view.unmount();
    render(<BudgetEditorPanel caseId="42" budget={{ items: mockUpsertCaseBudget.mock.calls[0][1].items }} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    expect(screen.getByRole('combobox', { name: /Acción para/ })).toHaveValue('REPARAR');
    expect(screen.getByRole('combobox', { name: /Nivel de daño para/ })).toHaveValue('GRAVE');
  });

  it('creates an action type, selects it in the edited item, and keeps the remaining budget data', async () => {
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    fireEvent.change(screen.getByPlaceholderText('Ej: Guardabarros del. der.'), { target: { value: 'Capot' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Acción para/ }), { target: { value: '__ADD_ACTION_TYPE__' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: '  Pulido fino  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tipo de acción' }));
    await waitFor(() => expect(mockCreateBudgetActionType).toHaveBeenCalledWith('  Pulido fino  '));
    expect(screen.getByRole('combobox', { name: /Acción para/ })).toHaveValue('CUSTOM_PULIDO');
    expect(screen.getByPlaceholderText('Ej: Guardabarros del. der.')).toHaveValue('Capot');
  });

  it('selects the existing action after a duplicate response', async () => {
    mockCreateBudgetActionType.mockRejectedValueOnce({ payload: { data: { budgetAction: { code: 'REPARAR', name: 'Reparar' } } } });
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    fireEvent.change(screen.getByRole('combobox', { name: /Acción para/ }), { target: { value: '__ADD_ACTION_TYPE__' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'reparar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tipo de acción' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Acción para/ })).toHaveValue('REPARAR'));
    expect(toast.message).toHaveBeenCalledWith('El tipo de acción “Reparar” ya existía. Lo seleccionamos.');
  });

  it('retains the budget and action name when action creation fails', async () => {
    mockCreateBudgetActionType.mockRejectedValueOnce(new Error('No hay conexión'));
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    fireEvent.change(screen.getByPlaceholderText('Ej: Guardabarros del. der.'), { target: { value: 'Capot' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Acción para/ }), { target: { value: '__ADD_ACTION_TYPE__' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Pulido fino' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar tipo de acción' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión'));
    expect(screen.getByLabelText('Nombre')).toHaveValue('Pulido fino');
    expect(screen.getByPlaceholderText('Ej: Guardabarros del. der.')).toHaveValue('Capot');
  });

  it('only exposes action creation with presupuesto.catalogo.gestionar', () => {
    session.authorities = ['presupuesto.ver'];
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    expect(screen.queryByRole('option', { name: 'Agregar tipo de acción' })).toBeNull();
    session.authorities = ['presupuesto.ver', 'presupuesto.catalogo.gestionar', 'proveedor.ver', 'documento.subir', 'documento.relacionar'];
  });
  it('blocks generation and identifies replacement parts whose decision is pending without losing edits', async () => {
    const pendingDecisionBudget = { items: [{ ...validBudget.items[0], affectedPiece: 'Óptica', actionCode: 'REEMPLAZAR_Y_PINTAR', partDecisionCode: 'A_VERIFICAR' }] };
    render(<BudgetEditorPanel caseId="42" budget={pendingDecisionBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.change(screen.getByPlaceholderText('Ej: Guardabarros del. der.'), { target: { value: 'Óptica delantera' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));

    expect(mockGenerateCaseBudget).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Definí Reemplazar o No reemplazar para: Óptica delantera.');
    expect(screen.getByRole('alert')).toHaveTextContent('Óptica delantera');
    expect(screen.getByPlaceholderText('Ej: Guardabarros del. der.')).toHaveValue('Óptica delantera');
  });

  it('generates when all replacement parts have a binary decision', async () => {
    const decidedReplacementBudget = { items: [{ ...validBudget.items[0], affectedPiece: 'Óptica', actionCode: 'REEMPLAZAR', partDecisionCode: 'DEBE_REEMPLAZARSE' }] };
    render(<BudgetEditorPanel caseId="42" budget={decidedReplacementBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));

    await waitFor(() => expect(mockGenerateCaseBudget).toHaveBeenCalled());
  });

  it('allows generation for a budget without replacement parts', async () => {
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));

    await waitFor(() => expect(mockGenerateCaseBudget).toHaveBeenCalled());
  });

  it('shows and executes the workshop replacement-parts refresh with its result', async () => {
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={workshopCaseDetail} workshopInfo={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Forzar actualización de repuestos' }));
    await waitFor(() => expect(mockSyncWorkshopReplacementParts).toHaveBeenCalledWith('42'));
  });
  it('allows lawyer-managed third-party claims to resynchronize existing budget parts', async () => {
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={lawyerCaseDetail} workshopInfo={{}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sincronizar repuestos' }));
    await waitFor(() => expect(mockSyncPartsFromBudget).toHaveBeenCalledWith('42'));
  });
  it('keeps hydration stable while catalog queries have no data and updates for a new budget', () => {
    catalogsReady = false;
    const view = render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    expect(screen.getByPlaceholderText('Ej: Guardabarros del. der.')).toHaveValue('Puerta');
    view.rerender(<BudgetEditorPanel caseId="42" budget={{ ...validBudget, items: [{ ...validBudget.items[0], affectedPiece: 'Capot' }] }} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    expect(screen.getByPlaceholderText('Ej: Guardabarros del. der.')).toHaveValue('Capot');
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  it('moves keyboard focus between semantic subtabs and announces the generated comparison', async () => {
    const { BudgetEditorPanel } = await import('./budget-editor-panel');
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    const contentTab = screen.getByRole('tab', { name: 'Contenido actual' });
    contentTab.focus(); fireEvent.keyDown(contentTab, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Comparación' })).toHaveFocus());
    expect(screen.getByRole('tabpanel', { name: 'Comparación' })).not.toHaveAttribute('hidden');
    fireEvent.click(screen.getByRole('button', { name: /generar presupuesto/i }));
    await waitFor(() => expect(screen.getByText(/se importaron 1 piezas/i)).toBeInTheDocument());
    // Regresión: la Idempotency-Key debe ser un UUID v4 válido incluso en
    // contextos inseguros (HTTP), donde crypto.randomUUID no existe.
    expect(mockGenerateCaseBudget).toHaveBeenCalledWith('42', expect.anything(), expect.stringMatching(UUID_V4));
  });

  it('generates once when clicked rapidly and releases the action after success', async () => {
    let resolveGeneration;
    mockGenerateCaseBudget.mockImplementation(() => new Promise((resolve) => { resolveGeneration = resolve; }));
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={workshopCaseDetail} workshopInfo={{}} />);

    const button = screen.getByRole('button', { name: 'Generar presupuesto' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(mockGenerateCaseBudget).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generando presupuesto...' })).toBeDisabled());
    resolveGeneration({ comparisonSnapshot: { importedPieceCount: 1 } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generar presupuesto' })).toBeEnabled());
  });

  it('releases generation and reports an actionable API error', async () => {
    mockGenerateCaseBudget.mockRejectedValueOnce(new Error('La patente es obligatoria para generar el presupuesto.'));
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={workshopCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('La patente es obligatoria para generar el presupuesto.'));
    expect(screen.getByRole('button', { name: 'Generar presupuesto' })).toBeEnabled();
  });

  it('cancels an abnormal wait and retries with the same idempotency key', async () => {
    vi.useFakeTimers();
    mockGenerateCaseBudget.mockImplementationOnce((_, __, ___, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelled'), { name: 'AbortError' })));
    })).mockResolvedValueOnce({ comparisonSnapshot: { importedPieceCount: 1 } });
    try {
      render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={workshopCaseDetail} workshopInfo={{}} />);

      fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));
      await vi.advanceTimersByTimeAsync(BUDGET_GENERATION_TIMEOUT_MS);

      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/tardó demasiado/i));
      expect(screen.getByRole('button', { name: 'Generar presupuesto' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Generar presupuesto' }));
      expect(mockGenerateCaseBudget).toHaveBeenCalledTimes(2);
      expect(mockGenerateCaseBudget.mock.calls[1][2]).toBe(mockGenerateCaseBudget.mock.calls[0][2]);
      await vi.runAllTimersAsync();
      expect(screen.getByRole('button', { name: 'Generar presupuesto' })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not expose comparison data or actions without presupuesto.ver', () => {
    session.authorities = [];
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);
    expect(screen.queryByRole('tab', { name: 'Comparación' })).toBeNull();
    expect(screen.queryByRole('tabpanel', { name: 'Comparación' })).toBeNull();
    session.authorities = ['presupuesto.ver', 'proveedor.ver', 'documento.subir', 'documento.relacionar'];
  });

  it('persists the deletion of a middle row without requiring a separate save', async () => {
    render(<BudgetEditorPanel caseId="42" budget={threeItemBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar tarea 2' }));

    await waitFor(() => expect(mockUpsertCaseBudget).toHaveBeenCalledWith('42', expect.objectContaining({
      items: expect.arrayContaining([
        expect.objectContaining({ affectedPiece: 'Puerta', visualOrder: 1 }),
        expect.objectContaining({ affectedPiece: 'Guardabarros', visualOrder: 3 }),
      ]),
    })));
    expect(mockUpsertCaseBudget.mock.calls.at(-1)[1].items).toHaveLength(2);
  });

  it('does not restore inactive budget rows after refreshing the budget data', () => {
    render(<BudgetEditorPanel caseId="42" budget={{ items: [{ ...validBudget.items[0], active: false }] }} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    expect(screen.queryByDisplayValue('Puerta')).not.toBeInTheDocument();
  });

  it('uploads each selected budget attachment with the case id and budget relation', async () => {
    const uploadIds = [91, 92];
    const uploadSessionIds = ['00000000-0000-4000-8000-000000000091', '00000000-0000-4000-8000-000000000092'];
    requestJson.mockImplementation((url) => {
      if (url === '/documents/catalogs') return Promise.resolve({ categories: [{ id: 8, code: 'OTRO' }] });
      if (url === '/document-uploads') return Promise.resolve({ uploadId: uploadSessionIds.shift(), nextChunk: 0, chunkCount: 1 });
      if (url.endsWith('/complete')) return Promise.resolve({ id: uploadIds.shift() });
      return Promise.resolve({});
    });
    const { container } = render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: /agregar archivos/i }));
    const input = container.querySelector('input[type="file"]');
    fireEvent.change(input, { target: { files: [new File(['a'], 'uno.pdf', { type: 'application/pdf' }), new File(['b'], 'dos.pdf', { type: 'application/pdf' })] } });

    await waitFor(() => expect(requestJson).toHaveBeenCalledWith('/document-uploads', expect.objectContaining({ method: 'POST' })));
    await waitFor(() => expect(uploadIds).toHaveLength(0));
    const requests = requestJson.mock.calls.filter(([url]) => url === '/document-uploads');
    expect(requests.map(([, options]) => JSON.parse(options.body))).toMatchObject(['uno.pdf', 'dos.pdf'].map((fileName) => ({
      caseId: 42, categoryId: 8, chunkCount: 1, fileName,
      relation: { caseId: 42, entityType: 'CASO', entityId: 42, moduleCode: 'PRESUPUESTO' },
    })));
    expect(requestJson.mock.calls.some(([url]) => /^\/documents\/\d+\/relations$/.test(url))).toBe(false);
  });

  it('uses relationId from the real case-documents contract when unlinking a budget attachment', async () => {
    const relation = { relationId: 77, documentId: 12, moduleCode: 'PRESUPUESTO' };
    budgetDocuments = [withBudgetDocumentRelation({ id: 12, fileName: 'reparacion.jpg', mimeType: 'image/jpeg' }, relation)];
    render(<BudgetEditorPanel caseId="42" budget={validBudget} caseDetail={particularCaseDetail} workshopInfo={{}} />);

    fireEvent.click(screen.getByRole('button', { name: 'Desvincular reparacion.jpg' }));
    fireEvent.click(screen.getByRole('button', { name: /^desvincular$/i }));

    await waitFor(() => expect(requestJson).toHaveBeenCalledWith('/document-relations/77', { method: 'DELETE' }));
  });
});
