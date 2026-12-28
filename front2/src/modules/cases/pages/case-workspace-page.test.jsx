import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CaseWorkspacePage, countCompletedStages, formatDisplayValue, getFichaSummary, getNextStepDescriptor } from './case-workspace-page';

const mockGetCaseWorkspace = vi.fn();
const mockRequestJson = vi.fn();
const mockSearchReferenciadores = vi.fn();
const mockOverrideVisibleState = vi.fn();
const mockInvalidateQueries = vi.fn();
const mockUseQuery = vi.fn();

let currentCaseId = '1';

vi.mock('react-router-dom', () => ({
  useParams: () => ({ caseId: currentCaseId }),
}));

vi.mock('@/modules/cases/api/cases-api', () => ({
  getCaseWorkspace: (...args) => mockGetCaseWorkspace(...args),
  searchReferenciadores: (...args) => mockSearchReferenciadores(...args),
  overrideVisibleState: (...args) => mockOverrideVisibleState(...args),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args) => mockUseQuery(...args),
  useMutation: ({ mutationFn, onSuccess, onError }) => ({
    isPending: false,
    mutate: async (...args) => {
      try {
        const result = await mutationFn?.(...args);
        await onSuccess?.(result, ...args);
      } catch (error) {
        onError?.(error);
      }
    },
  }),
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));

vi.mock('@/shared/api/http-client', () => ({
  requestJson: (...args) => mockRequestJson(...args),
}));

vi.mock('@/modules/auth/providers/session-provider', () => ({
  useSession: () => ({ session: { capabilities: { canOverrideVisibleStates: true } } }),
}));

vi.mock('@/modules/cases/components/budget-editor-panel', () => ({
  BudgetEditorPanel: () => <div>Budget panel</div>,
}));

vi.mock('@/modules/cases/components/repair-editor-panel', () => ({
  RepairEditorPanel: () => <div>Repair panel</div>,
}));
vi.mock('@/modules/cases/components/task-agenda', () => ({
  TaskAgenda: ({ caseId, organizationId, branchId }) => <div data-testid="task-agenda" data-case-id={caseId} data-organization-id={organizationId} data-branch-id={branchId}>Agenda de tareas</div>,
}));
vi.mock('@/modules/cases/components/documents-section', () => ({
  DocumentsSection: ({ caseId, moduleCode, includeHistorical, title }) => <div data-testid="summary-documents" data-case-id={caseId} data-module-code={moduleCode} data-include-historical={String(includeHistorical)}>{title}<button type="button">Agregar items</button></div>,
}));
vi.mock('@/modules/cases/components/third-party-lawyer-editor', () => ({
  ThirdPartyLawyerEditor: ({ caseId, caseDetail }) => <output data-testid="lawyer-editor-context">{JSON.stringify({ caseId, caseDetail })}</output>,
}));

vi.mock('@/modules/cases/components/payments-editor-panel', () => ({
  PaymentsEditorPanel: ({ nroCleas, cleasAgreedAmount, cleasFranchiseDistribution }) => nroCleas !== undefined ? (
    <div>
       <div>Payments panel {nroCleas} {cleasAgreedAmount}</div>
       <output data-testid="cleas-franchise-distribution">{JSON.stringify(cleasFranchiseDistribution)}</output>
    </div>
  ) : <div>Payments panel</div>,
}));

vi.mock('@/shared/ui/dialog', () => ({
  Dialog: ({ open, title, description, children }) => (open ? <div><h2>{title}</h2><p>{description}</p>{children}</div> : null),
}));

const baseWorkspace = {
  caseDetail: {
    id: 1,
    folderCode: 'ZP-2026-0001',
    caseTypeCode: 'PARTICULAR',
    principalCustomerPersonId: 11,
    principalVehicleId: 22,
    principalCustomerName: 'Juan Perez',
    principalVehiclePlate: 'ABC123',
    createdAt: '2026-06-23T10:00:00Z',
    createdByDisplayName: 'Demo Admin',
    closedAt: null,
    referenced: false,
    visibleTramiteState: { code: 'INGRESADO', label: 'Ingresado' },
    visibleRepairState: { code: 'DAR_TURNO', label: 'Dar turno' },
  },
  readiness: {
    caseId: 1,
    caseTypeCode: 'PARTICULAR',
    tabs: [
      { tabCode: 'FICHA_TECNICA', allowed: true, completed: false, blockingReasons: ['Falta marca del vehiculo', 'Falta modelo del vehiculo'], warningReasons: [] },
      { tabCode: 'PRESUPUESTO', allowed: true, completed: false, blockingReasons: ['Falta cargar el presupuesto'], warningReasons: [] },
      { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['Debe cerrar el presupuesto antes de avanzar a gestion reparacion'], warningReasons: [] },
      { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: ['Falta presupuesto para calcular el total cotizado'], warningReasons: [] },
    ],
  },
  budget: null,
  financeSummary: { caseId: 1 },
  particularFinanceSummary: {
    caseId: 1,
    quotedTotal: 0,
    customerPaid: 0,
    pendingBalance: 0,
    hasAdvancePayment: false,
    paidInFull: false,
    paidInFullAt: null,
  },
  latestAppointment: null,
  latestIntake: null,
  latestOutcome: null,
  paymentBreakdown: null,
  widgets: {
    budget: { exists: false, reportStatusCode: null, totalQuoted: null },
    repair: { hasAppointment: false, hasIntake: false, hasDefinitiveOutcome: false },
  },
  workflowActions: { actions: [] },
  workshopInfo: {},
};

const personResponse = {
  publicId: 'PER-001',
  tipoPersona: 'fisica',
  nombreMostrar: 'Perez, Juan',
  nombre: 'Juan',
  apellido: 'Perez',
  razonSocial: null,
  tipoDocumentoCodigo: 'DNI',
  numeroDocumento: '30111222',
  numeroDocumentoNormalizado: '30111222',
  cuitCuil: '',
  telefonoPrincipal: '3415551111',
  emailPrincipal: 'juan@test.com',
  ocupacion: '',
  fechaNacimiento: '1990-01-05',
  estadoCivilCodigo: 'NO_INFORMA',
  observaciones: '',
  activo: true,
};

const vehicleResponse = {
  publicId: 'VEH-001',
  brandId: null,
  modelId: null,
  brandText: '',
  modelText: '',
  plate: 'ABC123',
  normalizedPlate: 'ABC123',
  year: 2022,
  vehicleTypeCode: 'SEDAN',
  usageCode: 'PARTICULAR',
  transmissionCode: 'MANUAL',
  color: '',
  paintCode: '',
  chasis: '',
  motor: '',
  mileage: 12345,
  observaciones: '',
  activo: true,
};

const vehicleCatalogs = {
  vehicleTypeCodes: [{ code: 'SEDAN' }],
  usageCodes: [{ code: 'PARTICULAR' }],
  transmissionCodes: [{ code: 'MANUAL' }],
};

let referenciadorSearchResults = [];

const renderPage = async (workspace = baseWorkspace, auditEvents = []) => {
  mockGetCaseWorkspace.mockResolvedValue(workspace);
  mockUseQuery.mockImplementation(({ queryKey }) => {
    if (queryKey[2] === 'workspace') return { data: workspace, isLoading: false, isError: false };
    if (queryKey[2] === 'tasks') return { data: { items: [{ id: 1, statusCode: 'PENDIENTE', dueDate: '2026-06-30' }] }, isLoading: false, isError: false };
    if (queryKey[1] === 11 || queryKey[1] === '11') return { data: personResponse, isLoading: false, isError: false };
    if (queryKey[1] === 22 || queryKey[1] === '22') return { data: vehicleResponse, isLoading: false, isError: false };
    if (queryKey[0] === 'vehicles' && queryKey[1] === 'catalogs') return { data: vehicleCatalogs, isLoading: false, isError: false };
    if (queryKey[0] === 'referenciadores') return { data: referenciadorSearchResults, isLoading: false, isError: false, isFetching: false };
    if (queryKey[2] === 'audit') return { data: auditEvents, isLoading: false, isError: false };
    return { data: undefined, isLoading: false, isError: false };
  });
  mockRequestJson.mockResolvedValue({ ok: true });

  const result = render(
    <CaseWorkspacePage />
  );

  await screen.findByText('ZP-2026-0001');
  return result;
};

describe('case workspace helpers', () => {
  it('no cuenta Resumen como etapa', () => {
    expect(countCompletedStages(baseWorkspace.readiness.tabs)).toBe(0);
    expect(countCompletedStages([
      { tabCode: 'DETALLES', completed: true },
      { tabCode: 'FICHA_TECNICA', completed: true },
      { tabCode: 'PRESUPUESTO', completed: false },
      { tabCode: 'GESTION_REPARACION', completed: false },
      { tabCode: 'PAGOS', completed: false },
    ])).toBe(1);
  });

  it('resuelve el proximo paso segun estado real', () => {
    expect(getNextStepDescriptor({ tabs: baseWorkspace.readiness.tabs, budget: null, widgets: baseWorkspace.widgets, particularFinanceSummary: baseWorkspace.particularFinanceSummary }).label)
      .toBe('Completar datos de la ficha tecnica');

    const withFichaReady = {
      ...baseWorkspace,
      readiness: {
        ...baseWorkspace.readiness,
        tabs: baseWorkspace.readiness.tabs.map((tab) => (tab.tabCode === 'FICHA_TECNICA' ? { ...tab, completed: true, blockingReasons: [] } : tab)),
      },
    };
    expect(getNextStepDescriptor({ tabs: withFichaReady.readiness.tabs, budget: null, widgets: withFichaReady.widgets, particularFinanceSummary: withFichaReady.particularFinanceSummary }).label)
      .toBe('Cargar presupuesto');

    const withOpenBudget = {
      tabs: [
        { tabCode: 'FICHA_TECNICA', completed: true, allowed: true, blockingReasons: [] },
        { tabCode: 'PRESUPUESTO', completed: false, allowed: true, blockingReasons: ['El presupuesto todavia no fue cerrado'] },
        { tabCode: 'GESTION_REPARACION', completed: false, allowed: false, blockingReasons: ['Debe cerrar el presupuesto antes de avanzar a gestion reparacion'] },
        { tabCode: 'PAGOS', completed: false, allowed: true, blockingReasons: ['Todavia no se registraron pagos del cliente'] },
      ],
      budget: { reportStatusCode: 'BORRADOR' },
      widgets: { budget: { exists: true }, repair: { hasAppointment: false, hasIntake: false, hasDefinitiveOutcome: false } },
      particularFinanceSummary: { pendingBalance: 1210, customerPaid: 0 },
    };
    expect(getNextStepDescriptor(withOpenBudget).label).toBe('Completar y cerrar presupuesto');

    expect(getNextStepDescriptor({
      ...withOpenBudget,
      budget: { reportStatusCode: 'CERRADO' },
      visibleTramiteState: { code: 'PASADO_A_PAGOS' },
    })).toEqual(expect.objectContaining({ label: 'Registrar o completar el pago', targetTab: 'PAGOS', actionable: true }));
  });

  it('no marca ficha como completa si faltan obligatorios', () => {
    expect(getFichaSummary(baseWorkspace.readiness.tabs[0]).label).toBe('Faltan 2 datos');
    expect(getFichaSummary({ completed: true, blockingReasons: [] }).label).toBe('Ficha completa');
  });

  it('normaliza valores de lectura', () => {
    expect(formatDisplayValue('NO_INFORMA')).toBe('No informa');
    expect(formatDisplayValue('MANUAL')).toBe('Manual');
    expect(formatDisplayValue(false)).toBe('No');
    expect(formatDisplayValue('')).toBe('Sin informar');
  });
});

describe('CaseWorkspacePage UI', () => {
  beforeEach(() => {
    mockGetCaseWorkspace.mockReset();
    mockRequestJson.mockReset();
    mockUseQuery.mockReset();
    mockInvalidateQueries.mockReset();
    mockSearchReferenciadores.mockReset();
    mockOverrideVisibleState.mockReset();
    currentCaseId = '1';
    referenciadorSearchResults = [];
  });

  it('mantiene solo una seccion activa y deja pagos accesible', async () => {
    await renderPage();

    const selectedTabs = screen.getAllByRole('tab').filter((tab) => tab.getAttribute('aria-selected') === 'true');
    expect(selectedTabs).toHaveLength(1);
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByRole('tab', { name: /gesti[oó]n reparaci[oó]n/i })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('0 de 4 etapas completas')).toBeInTheDocument();
  });

  it.each([
    ['SIN_PRESENTAR', 'Sin presentar'],
    ['PRESENTADO_PD', 'Presentado (PD)'],
    ['EN_TRAMITE', 'En trámite'],
    ['ACORDADO', 'Acordado'],
    ['PASADO_A_PAGOS', 'Pasado a pagos'],
    ['PAGADO', 'Pagado'],
  ])('muestra el estado de trámite Todo Riesgo en el encabezado: %s', async (code, label) => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'TODO_RIESGO', visibleTramiteState: { code, label } },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'TODO_RIESGO' },
    });

    expect(screen.getByRole('button', { name: `Trámite: ${label}` })).toBeInTheDocument();
  });

  it('actualiza el estado del encabezado luego de recargar el workspace', async () => {
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'TODO_RIESGO', visibleTramiteState: { code: 'SIN_PRESENTAR', label: 'Sin presentar' } },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'TODO_RIESGO' },
    };
    const rendered = await renderPage(workspace);

    workspace.caseDetail = { ...workspace.caseDetail, visibleTramiteState: { code: 'EN_TRAMITE', label: 'En trámite' } };
    rendered.rerender(<CaseWorkspacePage />);

    expect(screen.getByRole('button', { name: 'Trámite: En trámite' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trámite: Sin presentar' })).toBeNull();
  });

  it.each(['PARTICULAR', 'TODO_RIESGO', 'GRANIZO', 'CLEAS', 'RECLAMO_TERCEROS', 'RECLAMO_TERCEROS_ABOGADO', 'RECUPERO_FRANQUICIA'])('muestra la agenda en Resumen para %s', async (caseTypeCode) => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode, organizationId: 7, branchId: 9 },
      readiness: { ...baseWorkspace.readiness, caseTypeCode },
    });

    expect(screen.getByTestId('task-agenda')).toHaveAttribute('data-case-id', '1');
    expect(screen.getByTestId('task-agenda')).toHaveAttribute('data-organization-id', '7');
    expect(screen.getByTestId('task-agenda')).toHaveAttribute('data-branch-id', '9');
  });

  it.each([
    ['2026-08-20T09:45:00', '20/08/2026 · 09:45'],
    ['2026-08-20', '20/08/2026'],
    [null, 'Sin registrar'],
  ])('muestra el egreso %s sin usar la fecha de cierre', async (outcomeAt, expected) => {
    await renderPage({
      ...baseWorkspace,
      latestOutcome: outcomeAt ? { outcomeAt } : null,
      caseDetail: { ...baseWorkspace.caseDetail, closedAt: '2026-08-27T12:00:00Z' },
    });

    expect(screen.getByText('Egreso (salida efectiva)').nextElementSibling.textContent).toBe(expected);
    expect(screen.getByText(/Cerrada el .*27.*2026/)).toBeInTheDocument();
  });

  it('muestra la documentación cargable solo en Resumen Particular y conserva el orden del resumen', async () => {
    const particularPage = await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, currentDocumentationStateCode: 'COMPLETA' },
    });

    const documentation = screen.getByTestId('summary-documents');
    const agenda = screen.getByTestId('task-agenda');
    const registry = screen.getByText('Registro');
    expect(documentation).toHaveAttribute('data-case-id', '1');
    expect(documentation).toHaveAttribute('data-module-code', 'GESTION_TRAMITE');
    expect(documentation).toHaveAttribute('data-include-historical', 'false');
    expect(screen.getByRole('button', { name: 'Agregar items' })).toBeInTheDocument();
    expect(documentation.compareDocumentPosition(agenda) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(agenda.compareDocumentPosition(registry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    particularPage.unmount();

    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'TODO_RIESGO' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'TODO_RIESGO' },
    });

    expect(screen.queryByTestId('summary-documents')).toBeNull();
  });

  it('muestra inicialmente solo anotaciones y permite ver todos los movimientos', async () => {
    await renderPage(baseWorkspace, [
      { id: 1, actionCode: 'nota_manual', actorDisplayName: 'Demo Admin', changeNote: 'Llamar al cliente', createdAt: '2026-06-23T10:00:00Z' },
      { id: 2, actionCode: 'crear_presupuesto', domain: 'presupuestos', actorDisplayName: 'Sistema', createdAt: '2026-06-23T11:00:00Z' },
    ]);

    const historyFilter = screen.getByLabelText('Vista del registro');
    expect(historyFilter).toHaveValue('annotations');
    expect(screen.getByText('Llamar al cliente')).toBeInTheDocument();
    expect(screen.queryByText('Creación de presupuesto')).toBeNull();

    fireEvent.change(historyFilter, { target: { value: 'all' } });

    expect(screen.getByText('Creación de presupuesto')).toBeInTheDocument();
  });

  it('preserva el día del turno en el resumen', async () => {
    await renderPage({
      ...baseWorkspace,
      latestAppointment: { appointmentDate: '2026-08-31', appointmentTime: '09:00' },
      widgets: { ...baseWorkspace.widgets, repair: { ...baseWorkspace.widgets.repair, hasAppointment: true } },
    });

    expect(screen.getByText('31/08/2026 · 09:00')).toBeInTheDocument();
    expect(screen.queryByText('30/08/2026 · 09:00')).toBeNull();
  });

  it('considera pagos de compañía y franquicia al cancelar un Todo Riesgo', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'TODO_RIESGO' },
      budget: { reportStatusCode: 'CERRADO' },
      widgets: { ...baseWorkspace.widgets, budget: { exists: true, reportStatusCode: 'CERRADO', totalQuoted: 2178000 } },
      paymentBreakdown: {
        client: { total: 800000, paid: 800000, pending: 0 },
        insurer: { total: 1150000, paid: 1150000, pending: 0 },
      },
    });

    expect(screen.getAllByText('Pagado')).toHaveLength(2);
    expect(within(screen.getByText('Pagado (cliente + Cía.)').parentElement).getByText(/\$.*1\.950\.000,00/)).toBeInTheDocument();
    expect(within(screen.getByText('Saldo pendiente').parentElement).getByText(/\$.*0,00/)).toBeInTheDocument();
  });

  it('abre Presupuesto para Todo Riesgo cuando el readiness del servidor lo habilita aunque Gestión del Trámite siga pendiente', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'TODO_RIESGO' },
      readiness: {
        ...baseWorkspace.readiness,
        caseTypeCode: 'TODO_RIESGO',
        tabs: [
          { tabCode: 'FICHA_TECNICA', allowed: true, completed: true, blockingReasons: [], warningReasons: [] },
          { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: ['Falta registrar fecha de presentacion del tramite'], warningReasons: [] },
          { tabCode: 'PRESUPUESTO', allowed: true, completed: false, blockingReasons: ['Falta cargar el presupuesto'], warningReasons: [] },
          { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['Debe cerrar el presupuesto antes de gestionar la reparacion'], warningReasons: [] },
          { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['Falta acordar cotizacion con la Cia. antes de registrar pagos'], warningReasons: [] },
        ],
      },
    });

    const budgetTab = screen.getByRole('tab', { name: /presupuesto/i });
    expect(budgetTab).toHaveAttribute('aria-disabled', 'false');
    await user.click(budgetTab);
    expect(screen.getByText('Budget panel')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Presupuesto de trabajos extras' })).toBeInTheDocument();
    expect(budgetTab).toHaveAttribute('aria-selected', 'true');
  });

  it('muestra las cinco etapas canónicas para CLEAS aunque readiness no las incluya', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [{ tabCode: 'FICHA_TECNICA', allowed: true, completed: true, blockingReasons: [], warningReasons: [] }] },
    });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining('Resumen'),
      expect.stringContaining('Ficha Técnica'),
      expect.stringContaining('Gestión del Trámite'),
      expect.stringContaining('Presupuesto'),
      expect.stringContaining('Gestión Reparación'),
      expect.stringContaining('Pagos'),
    ]));
    expect(screen.getByText('1 de 5 etapas completas')).toBeInTheDocument();
  });

  it('conserva el número CLEAS al recorrer Gestión del Trámite y Pagos', async () => {
    const user = userEvent.setup();
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: {
        ...baseWorkspace.readiness,
        caseTypeCode: 'CLEAS',
        tabs: [
          { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
          { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        ],
      },
    };
    await renderPage(workspace);

    await user.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    await user.type(screen.getByLabelText('N.º de CLEAS'), 'CLEAS-99');
    await user.type(screen.getByLabelText('Monto de cotización acordada'), '125000');
    await user.click(screen.getByRole('tab', { name: /pagos/i }));

    expect(screen.getByText('Payments panel CLEAS-99 125000')).toBeInTheDocument();
  });

  it('muestra los bloqueos downstream que entrega readiness para dictamen pendiente', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PRESUPUESTO', allowed: false, completed: false, blockingReasons: ['No se puede avanzar hasta recibir el dictamen.'], warningReasons: [] },
        { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['No se puede avanzar hasta recibir el dictamen.'], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['No se puede avanzar hasta recibir el dictamen.'], warningReasons: [] },
      ] },
    });

    for (const name of [/presupuesto/i, /gestión reparación/i]) {
      const tab = screen.getByRole('tab', { name });
      expect(tab).toHaveAttribute('aria-disabled', 'true');
      await user.click(tab);
      expect(screen.getAllByText('No se puede avanzar hasta recibir el dictamen.').length).toBeGreaterThan(0);
    }
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');
  });

  it('no abre etapas bloqueadas para daño total con dictamen pendiente', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PRESUPUESTO', allowed: false, completed: false, blockingReasons: ['El dictamen CLEAS sobre daño total sigue pendiente.'], warningReasons: [] },
        { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['El dictamen CLEAS sobre daño total sigue pendiente.'], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['El dictamen CLEAS sobre daño total sigue pendiente.'], warningReasons: [] },
      ] },
    });

    for (const name of [/presupuesto/i, /gestión reparación/i]) {
      const tab = screen.getByRole('tab', { name });
      expect(tab).toHaveAttribute('aria-disabled', 'true');
      await user.click(tab);
      expect(screen.getByText(/Detalle de (Presupuesto|Gestión Reparación|Pagos)/)).toBeInTheDocument();
      expect(screen.getAllByText('El dictamen CLEAS sobre daño total sigue pendiente.').length).toBeGreaterThan(0);
    }
    expect(screen.queryByText('Budget panel')).toBeNull();
    expect(screen.queryByText('Repair panel')).toBeNull();
    await user.click(screen.getByRole('tab', { name: /pagos/i }));
    expect(screen.getByText('Payments panel')).toBeInTheDocument();
  });

  it('renderiza el readiness incompleto favorable de daño total como pendiente o bloqueado', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'FICHA_TECNICA', allowed: true, completed: true, blockingReasons: [], warningReasons: [] },
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: ['Falta la fecha del siniestro'], warningReasons: [] },
        { tabCode: 'PRESUPUESTO', allowed: true, completed: false, blockingReasons: ['Falta cargar el presupuesto'], warningReasons: [] },
        { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['Debe generar el presupuesto antes de gestionar la reparacion'], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['Falta acordar cotizacion con la Cia. antes de registrar pagos'], warningReasons: [] },
      ] },
    });

    for (const name of [/gestión del trámite/i, /presupuesto/i]) {
      const tab = screen.getByRole('tab', { name });
      expect(tab).toHaveAttribute('aria-disabled', 'false');
      expect(within(tab).queryByText('Completa')).toBeNull();
      expect(within(tab).getByText('Pendiente')).toBeInTheDocument();
    }
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');

    const repairTab = screen.getByRole('tab', { name: /gestión reparación/i });
    expect(repairTab).toHaveAttribute('aria-disabled', 'true');
    expect(within(repairTab).getByText('Bloqueada')).toBeInTheDocument();
    expect(screen.getByText('1 de 5 etapas completas')).toBeInTheDocument();
  });

  it('conserva la distribución de franquicia entre Tramitación y Pagos y la reinicia al cambiar de carpeta', async () => {
    const user = userEvent.setup();
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    };
    const rendered = await renderPage(workspace);

    await user.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    await user.selectOptions(screen.getByLabelText('CLEAS sobre'), 'FRANQUICIA');
    await user.selectOptions(screen.getAllByLabelText('Dictamen')[0], 'EN_CONTRA');
    await user.type(screen.getByLabelText('Monto de franquicia'), '1000000');
    await user.selectOptions(screen.getByLabelText('¿La Cía. exige pago de franquicia?'), 'PARCIAL');
    await user.type(screen.getByLabelText('Monto que la Cía. exige al cliente'), '500000');
    await user.click(screen.getByRole('tab', { name: /pagos/i }));

    expect(screen.getByTestId('cleas-franchise-distribution')).toHaveTextContent('"franchiseAmount":"1000000"');
    expect(screen.getByTestId('cleas-franchise-distribution')).toHaveTextContent('"companyRequiredAmount":"500000"');
    currentCaseId = '2';
    rendered.rerender(<CaseWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('cleas-franchise-distribution')).toHaveTextContent('"franchiseAmount":""'));
  });

  it('mantiene sincronizado el total exigido al editar la franquicia antes de ir a Pagos', async () => {
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    };
    await renderPage(workspace);

    fireEvent.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    fireEvent.change(screen.getByLabelText('CLEAS sobre'), { target: { value: 'FRANQUICIA' } });
    fireEvent.change(screen.getAllByLabelText('Dictamen')[0], { target: { value: 'EN_CONTRA' } });
    fireEvent.change(screen.getByLabelText('Monto de franquicia'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('¿La Cía. exige pago de franquicia?'), { target: { value: 'TOTAL' } });
    fireEvent.change(screen.getByLabelText('Monto de franquicia'), { target: { value: '1200000' } });
    fireEvent.click(screen.getByRole('tab', { name: /pagos/i }));

    expect(screen.getByTestId('cleas-franchise-distribution')).toHaveTextContent('"franchiseAmount":"1200000"');
    expect(screen.getByTestId('cleas-franchise-distribution')).toHaveTextContent('"companyRequiredAmount":"1200000"');
  }, 15_000);

  it('hidrata el cierre persistido y los bloqueos adversos desde el workspace', async () => {
    const user = userEvent.setup();
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS', closedAt: '2026-08-27T12:00:00Z' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'FICHA_TECNICA', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PRESUPUESTO', allowed: false, completed: false, blockingReasons: ['Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.'], warningReasons: [] },
        { tabCode: 'GESTION_REPARACION', allowed: false, completed: false, blockingReasons: ['Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.'], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.'], warningReasons: [] },
      ] },
    };
    await renderPage(workspace);

    await user.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    expect(screen.getAllByText('Caso cerrado').length).toBeGreaterThan(0);
    expect(screen.getByRole('alert')).toHaveTextContent('Cerrado por dictamen CLEAS en contra');
    expect(screen.getByLabelText('CLEAS sobre')).toBeDisabled();
    expect(screen.getByLabelText('Dictamen')).toBeDisabled();
    expect(screen.queryByLabelText('N.º de CLEAS')).toBeNull();
    const tramiteButton = screen.getByRole('button', { name: /trámite: ingresado/i });
    const repairButton = screen.getByRole('button', { name: /reparación: dar turno/i });
    expect(tramiteButton).toBeDisabled();
    expect(repairButton).toBeDisabled();
    await user.click(tramiteButton);
    await user.click(repairButton);
    expect(screen.queryByText('Cambiar estado de Trámite')).toBeNull();
    expect(mockOverrideVisibleState).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: /pagos/i }));
    expect(screen.getAllByText('Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');
  });

  it('mantiene Pagos accesible cuando el cierre CLEAS actualiza el readiness', async () => {
    const user = userEvent.setup();
    const openWorkspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    };
    const closedWorkspace = {
      ...openWorkspace,
      caseDetail: { ...openWorkspace.caseDetail, closedAt: '2026-08-27T12:00:00Z' },
      readiness: { ...openWorkspace.readiness, tabs: [
        { tabCode: 'PAGOS', allowed: false, completed: false, blockingReasons: ['Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.'], warningReasons: [] },
      ] },
    };
    let workspace = openWorkspace;
    mockUseQuery.mockImplementation(({ queryKey }) => {
      if (queryKey[2] === 'workspace') return { data: workspace, isLoading: false, isError: false };
      if (queryKey[2] === 'tasks') return { data: { items: [] }, isLoading: false, isError: false };
      if (queryKey[1] === 11 || queryKey[1] === '11') return { data: personResponse, isLoading: false, isError: false };
      if (queryKey[1] === 22 || queryKey[1] === '22') return { data: vehicleResponse, isLoading: false, isError: false };
      if (queryKey[0] === 'vehicles' && queryKey[1] === 'catalogs') return { data: vehicleCatalogs, isLoading: false, isError: false };
      if (queryKey[0] === 'referenciadores') return { data: [], isLoading: false, isError: false, isFetching: false };
      if (queryKey[2] === 'audit') return { data: [], isLoading: false, isError: false };
      return { data: undefined, isLoading: false, isError: false };
    });
    const rendered = render(<CaseWorkspacePage />);
    await screen.findByText('ZP-2026-0001');

    await user.click(screen.getByRole('tab', { name: /pagos/i }));
    expect(screen.getByText('Payments panel')).toBeInTheDocument();

    workspace = closedWorkspace;
    rendered.rerender(<CaseWorkspacePage />);

    expect(screen.queryByText('Detalle de Pagos')).toBeNull();
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByText('Payments panel')).toBeInTheDocument();
  });

  it('does not offer closure or block tabs for the exact unfavorable franchise branch', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    });

    await user.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    await user.selectOptions(screen.getByLabelText('CLEAS sobre'), 'FRANQUICIA');
    await user.selectOptions(screen.getAllByLabelText('Dictamen')[0], 'EN_CONTRA');
    expect(screen.queryByRole('button', { name: 'Cerrar caso' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: /pagos/i }));
    expect(screen.getByRole('tab', { name: /pagos/i })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.queryByText('Esta etapa no está disponible porque el caso CLEAS fue cerrado por dictamen en contra.')).toBeNull();
  });

  it('confirma el cierre mediante el endpoint backend, sin simular estado local', async () => {
    const user = userEvent.setup();
    const workspace = {
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'CLEAS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'CLEAS', tabs: [{ tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] }] },
    };
    await renderPage(workspace);
    await user.click(screen.getByRole('tab', { name: /gestión del trámite/i }));
    await user.selectOptions(screen.getAllByLabelText('Dictamen')[0], 'EN_CONTRA');
    await user.click(screen.getByRole('button', { name: 'Cerrar caso' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mockRequestJson).not.toHaveBeenCalledWith('/cases/1/cleas/close', { method: 'POST' });

    await user.click(screen.getByRole('button', { name: 'Cerrar caso' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar cierre' }));
    expect(mockRequestJson).toHaveBeenCalledWith('/cases/1/cleas/close', { method: 'POST' });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['cases', '1', 'workspace'] });
  });

  it('muestra saldo pendiente de presupuesto y no saldo $0 como pago completo', async () => {
    await renderPage();

    const pagosCard = screen.getByText('Pagos', { selector: 'p' }).closest('div');
    expect(within(pagosCard).getAllByText('Pendiente de presupuesto').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pagado')).not.toBeInTheDocument();
  });

  it('oculta ids y normalizados en ficha tecnica sin perder los datos visibles', async () => {
    await renderPage();

    await userEvent.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));
    await screen.findByRole('heading', { name: 'Ficha tecnica' });

    expect(screen.getAllByText('Sin informar').length).toBeGreaterThan(0);
    expect(screen.queryByText('PER-001')).not.toBeInTheDocument();
    expect(screen.queryByText('VEH-001')).not.toBeInTheDocument();
    expect(screen.getByText('Nombre visible')).toBeInTheDocument();
    expect(screen.getByText('30111222')).toBeInTheDocument();
    expect(screen.queryByText('Documento normalizado')).not.toBeInTheDocument();
    expect(screen.queryByText('Patente normalizada')).not.toBeInTheDocument();
    expect(screen.getByText('No informa')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getAllByText('Si').length).toBeGreaterThan(0);
  });

  it.each(['PARTICULAR', 'TODO_RIESGO', 'GRANIZO', 'CLEAS', 'RECLAMO_TERCEROS', 'RECLAMO_TERCEROS_ABOGADO', 'RECUPERO_FRANQUICIA'])('muestra la titularidad registral en Ficha técnica de %s', async (caseTypeCode) => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode },
      readiness: { ...baseWorkspace.readiness, caseTypeCode },
    });

    await userEvent.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));

    expect(screen.getByRole('heading', { name: 'Titularidad registral' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar titularidad' })).toBeInTheDocument();
  });

  it('muestra los datos del trámite de abogado sólo en Gestión del Trámite', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO', tabs: [
        { tabCode: 'FICHA_TECNICA', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    });

    await userEvent.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));

    expect(screen.queryByRole('heading', { name: 'Datos del trámite' })).not.toBeInTheDocument();
    expect(screen.queryByText('Datos del seguro')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /gestión del trámite/i }));

    expect(screen.getByText('Datos del trámite')).toBeInTheDocument();
    expect(screen.getByLabelText('Fecha del siniestro')).toBeInTheDocument();
    expect(screen.getByLabelText('Fecha presentado')).toBeInTheDocument();
    expect(screen.getByText('Datos del seguro')).toBeInTheDocument();
    const text = document.body.textContent;
    expect(text.indexOf('Datos del trámite')).toBeLessThan(text.indexOf('Datos del seguro'));
  });

  it('no muestra los datos del trámite de abogado para otros tipos en Gestión del Trámite', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'RECLAMO_TERCEROS' },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'RECLAMO_TERCEROS', tabs: [
        { tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] },
      ] },
    });
    await userEvent.click(screen.getByRole('tab', { name: /gestión del trámite/i }));

    expect(screen.queryByRole('heading', { name: 'Datos del trámite' })).not.toBeInTheDocument();
  });

  it('conserva los campos de edicion existentes', async () => {
    await renderPage();

    await userEvent.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));
    await userEvent.click(screen.getByRole('button', { name: /editar ficha/i }));

    expect(screen.getByLabelText('Nombre')).toBeInTheDocument();
    expect(screen.getByLabelText('Apellido')).toBeInTheDocument();
    expect(screen.getByLabelText('Marca')).toBeInTheDocument();
    expect(screen.getByLabelText('Modelo')).toBeInTheDocument();
    expect(screen.getByLabelText('Patente')).toBeInTheDocument();
    expect(screen.getByLabelText('Kilometraje')).toBeInTheDocument();
  });

  it('persiste el referenciador seleccionado al guardar la ficha tecnica', async () => {
    const user = userEvent.setup();
    const referenciador = { id: 77, displayName: 'Ana Referidora', telefono: '3415552222' };
    referenciadorSearchResults = [referenciador];
    await renderPage();

    await user.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));
    await user.click(screen.getByRole('button', { name: /editar ficha/i }));
    await user.selectOptions(screen.getByLabelText('Referenciado'), 'SI');
    await user.type(screen.getByPlaceholderText('Buscar por nombre...'), 'An');
    await user.click(await screen.findByRole('button', { name: /ana referidora/i }));
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(mockRequestJson).toHaveBeenLastCalledWith('/cases/1', {
      method: 'PUT',
      body: JSON.stringify({
        referenced: true,
        referredByPersonId: null,
        referenciadorId: 77,
        referredByText: null,
        priorityCode: null,
        generalObservations: null,
        closedAt: null,
        archivedAt: null,
      }),
    });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['cases', '1', 'workspace'] });
  });

  it('limpia el referenciador al desmarcar una carpeta referenciada', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, referenced: true, referenciadorId: 77 },
    });

    await user.click(screen.getByRole('tab', { name: /ficha t[eé]cnica/i }));
    await user.click(screen.getByRole('button', { name: /editar ficha/i }));
    await user.selectOptions(screen.getByLabelText('Referenciado'), 'NO');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(JSON.parse(mockRequestJson.mock.calls.at(-1)[1].body)).toMatchObject({
      referenced: false,
      referenciadorId: null,
    });
  });

  it('usa scroll horizontal controlado para tabs responsive', async () => {
    await renderPage();

    expect(screen.getByTestId('workspace-tabs-scroll')).toHaveClass('overflow-x-auto');
  });

  it('permite todos los estados manuales de PARTICULAR y volver a automático', async () => {
    const user = userEvent.setup();
    mockOverrideVisibleState.mockResolvedValue(undefined);
    await renderPage({
      ...baseWorkspace,
      caseDetail: {
        ...baseWorkspace.caseDetail,
        visibleTramiteState: { code: 'RECHAZADO', label: 'Rechazado', manualOverride: true },
      },
    });

    await user.click(screen.getByRole('button', { name: /trámite: rechazado/i }));

    expect(screen.getByRole('option', { name: 'Sin presentar' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Acordado' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Pagado' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Desistido' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /volver a automático/i }));

    expect(mockOverrideVisibleState).toHaveBeenCalledWith('1', 'tramite', null, '');
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: ['cases'] });
  });

  it.each([
    [/^trámite:/i, 'tramite', 'DESISTIDO'],
    [/^reparación:/i, 'reparacion', 'RECHAZADO'],
  ])('permite guardar %s sin motivo', async (buttonName, domain, stateCode) => {
    const user = userEvent.setup();
    mockOverrideVisibleState.mockResolvedValue(undefined);
    await renderPage();

    const statusButton = screen.getByRole('button', { name: buttonName });
    await user.click(statusButton);
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Borrador cancelado');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(statusButton);

    expect(screen.getByLabelText('Motivo (opcional)')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Nuevo estado'), stateCode);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(mockOverrideVisibleState).toHaveBeenCalledWith('1', domain, stateCode, '');
  });

  it.each(['TODO_RIESGO', 'GRANIZO', 'RECLAMO_TERCEROS', 'RECLAMO_TERCEROS_ABOGADO', 'RECUPERO_FRANQUICIA', 'CLEAS'])('permite cambiar cada estado de forma independiente: %s', async (caseTypeCode) => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: {
        ...baseWorkspace.caseDetail,
        caseTypeCode,
        visibleTramiteState: { code: 'PAGADO', label: 'Pagado' },
        visibleRepairState: { code: 'NO_DEBE_REPARARSE', label: 'No debe repararse' },
      },
    });

    const tramiteButton = screen.getByRole('button', { name: /trámite: pagado/i });
    const repairButton = screen.getByRole('button', { name: /reparación: no debe repararse/i });
    expect(tramiteButton).toBeEnabled();
    expect(repairButton).toBeEnabled();
    await user.click(tramiteButton);
    expect(screen.getByText('Cambiar estado de Trámite')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cancelar/i }));
    await user.click(repairButton);
    expect(screen.getByText('Cambiar estado de Reparación')).toBeInTheDocument();
  });

  it('habilita los estados de RECLAMO_TERCEROS Taller para usuarios con permiso', async () => {
    await renderPage({
      ...baseWorkspace,
      caseDetail: {
        ...baseWorkspace.caseDetail,
        caseTypeCode: 'RECLAMO_TERCEROS',
        visibleTramiteState: { code: 'ACORDADO', label: 'Acordado' },
        visibleRepairState: { code: 'FALTAN_REPUESTOS', label: 'Faltan repuestos' },
      },
    });

    expect(screen.getByRole('button', { name: /trámite: acordado/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /reparación: faltan repuestos/i })).toBeEnabled();
  });

  it('passes the workspace case detail to the lawyer editor', async () => {
    const user = userEvent.setup();
    await renderPage({
      ...baseWorkspace,
      caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO', organizationId: 9, branchId: 3 },
      readiness: { ...baseWorkspace.readiness, caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO', tabs: [{ tabCode: 'ABOGADO', allowed: true, completed: false, blockingReasons: [], warningReasons: [] }] },
    });

    await user.click(screen.getByRole('tab', { name: /abogado/i }));
    expect(JSON.parse(screen.getByTestId('lawyer-editor-context').textContent)).toMatchObject({ caseId: '1', caseDetail: { caseTypeCode: 'RECLAMO_TERCEROS_ABOGADO', organizationId: 9, branchId: 3 } });
  });

  it('renders the recovery lawyer tab only when readiness exposes it', async () => {
    await renderPage({ ...baseWorkspace, caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'RECUPERO_FRANQUICIA' }, readiness: { ...baseWorkspace.readiness, caseTypeCode: 'RECUPERO_FRANQUICIA', tabs: [{ tabCode: 'GESTION_TRAMITE', allowed: true, completed: false, blockingReasons: [], warningReasons: [] }, { tabCode: 'PAGOS', allowed: true, completed: false, blockingReasons: [], warningReasons: [] }] } });
    expect(screen.queryByRole('tab', { name: /abogado/i })).not.toBeInTheDocument();
  });

  it('opens the canonical lawyer editor for a lawyer-managed recovery tab', async () => {
    const user = userEvent.setup();
    await renderPage({ ...baseWorkspace, caseDetail: { ...baseWorkspace.caseDetail, caseTypeCode: 'RECUPERO_FRANQUICIA' }, readiness: { ...baseWorkspace.readiness, caseTypeCode: 'RECUPERO_FRANQUICIA', tabs: [{ tabCode: 'ABOGADO', allowed: true, completed: false, blockingReasons: [], warningReasons: [] }] } });
    await user.click(screen.getByRole('tab', { name: /abogado/i }));
    expect(screen.getByTestId('lawyer-editor-context')).toBeInTheDocument();
  });

  it('muestra el proximo paso operativo en resumen', async () => {
    await renderPage();

    expect(screen.getByText('Proximo paso')).toBeInTheDocument();
    expect(screen.getByText('Completar datos de la ficha tecnica')).toBeInTheDocument();
  });

  it('muestra ayuda util en navegacion cuando gestion esta bloqueada', async () => {
    await renderPage();

    expect(screen.getByText('Completa el presupuesto para habilitar Gestion de reparacion.')).toBeInTheDocument();
  });
});
