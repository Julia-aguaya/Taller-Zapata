import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FranchiseRecoveryEditor } from './franchise-recovery-editor';

const navigate = vi.fn();
let recovery = null;
let franchise = null;
let catalogs = { managerCodes: [], opinionCodes: [], paymentStatusCodes: [] };
let companies = [];
let workshop = null;
let contacts = [];
let people = {};
let obligations = [];
let mutations = [];

vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }) => { let data = catalogs; if (queryKey[2] === 'franchise-recovery-obligations') data = obligations; else if (queryKey[2] === 'franchise-recovery') data = recovery; else if (queryKey[2] === 'franchise') data = franchise; else if (queryKey[2] === 'third-party-workshop') data = workshop; else if (queryKey[2] === 'persons') data = []; else if (queryKey[0] === 'persons') data = people[queryKey[1]]; else if (queryKey[0] === 'insurance' && queryKey[1] === 'companies' && queryKey.length === 2) data = companies; else if (queryKey[0] === 'insurance' && queryKey[3] === 'contacts') data = contacts; return { data }; },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => {
    const mutation = { isPending: false, mutate: vi.fn() };
    mutations.push(mutation);
    return mutation;
  },
}));
vi.mock('@/shared/api/http-client', () => ({ requestJson: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/modules/cases/components/documents-section', () => ({ DocumentsSection: (props) => <div aria-label="Documentación" data-module={props.moduleCode} data-origin={props.originCode}>Documentación</div> }));

describe('FranchiseRecoveryEditor associated folder', () => {
  beforeEach(() => {
    navigate.mockReset();
    recovery = null;
    franchise = null;
    catalogs = { managerCodes: [], opinionCodes: [], paymentStatusCodes: [] };
    companies = [];
    workshop = null;
    contacts = [];
    people = {};
    obligations = [];
    mutations = [];
  });

  it('shows a clearly labeled navigation action for an associated folder', async () => {
    const user = userEvent.setup();
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042' };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    await user.click(screen.getByRole('button', { name: 'Abrir carpeta asociada CAR-042' }));
    expect(navigate).toHaveBeenCalledWith('/cases/42');
  });

  it('explains when there is no associated folder and does not offer navigation', () => {
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByText('Sin carpeta asociada.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /abrir carpeta asociada/i })).not.toBeInTheDocument();
  });

  it('offers only Taller and Abogado as recovery managers', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042' };
    catalogs = { managerCodes: [{ code: 'TALLER', name: 'Taller' }, { code: 'ABOGADO', name: 'Abogado' }, { code: 'CLIENTE', name: 'Cliente' }], opinionCodes: [], paymentStatusCodes: [] };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByRole('option', { name: 'Taller' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Abogado' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Cliente' })).not.toBeInTheDocument();
  });

  it('labels associated Todo Riesgo data as read-only source data', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042' };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByLabelText('Datos provenientes de la carpeta asociada')).toHaveTextContent('no se edita desde Recupero');
  });

  it('renders the initial general-data fields with backend-owned calculations', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042', baseFolderName: 'Todo Riesgo', incidentDate: '2026-01-10', presentedAt: '2026-01-12', prescriptionDate: '2029-01-12', daysInProcess: 3 };
    catalogs = { managerCodes: [{ code: 'TALLER', name: 'Taller' }], opinionCodes: [{ code: 'CULPA_COMPARTIDA', name: 'Culpa compartida' }], paymentStatusCodes: [] };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByLabelText('Fecha del siniestro')).toHaveValue('2026-01-10');
    expect(screen.getByLabelText('Fecha presentado')).toHaveValue('2026-01-12');
    expect(screen.getByLabelText('Prescripción del trámite')).toHaveValue('2029-01-12');
    expect(screen.getByLabelText('Prescripción del trámite')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Días tramitando')).toHaveValue('3');
    expect(screen.getByLabelText('Días tramitando')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Carpeta asociada')).toHaveValue('CAR-042 · Todo Riesgo');
    expect(screen.getByRole('option', { name: 'Culpa compartida' })).toBeInTheDocument();
  });

  it('shows insurance companies by name and marks imported associated-folder data', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042', baseFolderName: 'Cliente Base' };
    companies = [{ id: 91, name: 'Aseguradora del Sur' }];
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByLabelText('Datos del seguro')).toHaveTextContent('Datos traídos de la carpeta asociada CAR-042');
    expect(screen.getAllByRole('option', { name: 'Aseguradora del Sur' }).length).toBeGreaterThan(0);
    expect(screen.queryByText('91')).not.toBeInTheDocument();
  });

  it('prefills the linked franchise, allows an override, and prefers the saved amount after reopening', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042', recoveryAmount: null };
    franchise = { franchiseAmount: 1200.50, recoveryAmount: 300 };
    const view = render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    const amount = screen.getByRole('spinbutton', { name: 'Monto a recuperar' });
    expect(amount).toHaveValue(1200.50);
    expect(amount).not.toHaveAttribute('readonly');
    fireEvent.change(amount, { target: { value: '950.25' } });
    franchise = { franchiseAmount: 2000 };
    view.rerender(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(amount).toHaveValue(950.25);
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar', exact: true })[0]);
    expect(mutations.some(({ mutate }) => mutate.mock.calls.some(([payload]) => payload?.recoveryAmount === 950.25))).toBe(true);

    view.unmount();
    recovery = { ...recovery, recoveryAmount: 950.25 };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.getByRole('spinbutton', { name: 'Monto a recuperar' })).toHaveValue(950.25);
  });

  it('leaves missing amounts blank and can explicitly save zero without falling back to the linked amount', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042', recoveryAmount: null };
    const view = render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    const amount = screen.getByRole('spinbutton', { name: 'Monto a recuperar' });
    expect(amount).toHaveValue(null);
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar', exact: true })[0]);
    expect(mutations[0].mutate).toHaveBeenCalledWith(expect.objectContaining({ recoveryAmount: null }));
    fireEvent.change(amount, { target: { value: '0' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar', exact: true })[0]);
    expect(mutations.some(({ mutate }) => mutate.mock.calls.some(([payload]) => payload?.recoveryAmount === 0))).toBe(true);
    view.unmount();
    recovery = { ...recovery, recoveryAmount: 0 };
    franchise = { franchiseAmount: 500 };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.getByRole('spinbutton', { name: 'Monto a recuperar' })).toHaveValue(0);
  });

  it('preserves the saved lawyer when the manager catalog loads after the recovery', () => {
    recovery = { id: 7, managerCode: 'ABOGADO', baseCaseId: 42, baseFolderCode: 'CAR-042' };
    const { rerender } = render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    catalogs = { ...catalogs, managerCodes: [{ code: 'TALLER', name: 'Taller' }, { code: 'ABOGADO', name: 'Abogado' }] };
    rerender(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByLabelText('Gestiona')).toHaveValue('ABOGADO');
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar', exact: true })[0]);
    expect(mutations.some(({ mutate }) => mutate.mock.calls.some(([payload]) => payload?.managerCode === 'ABOGADO'))).toBe(true);
  });

  it('allows saving third-party claim data without requiring the insurer company', async () => {
    const user = userEvent.setup();
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    await user.type(screen.getByLabelText('N.º de reclamo / referencia'), 'REF-LOCAL');
    await user.click(screen.getByRole('button', { name: 'Guardar datos tercero' }));

    expect(mutations[mutations.length - 1].mutate).toHaveBeenCalledTimes(1);
    expect(mutations[mutations.length - 2].mutate).not.toHaveBeenCalled();
  });

  it('autocompletes an existing contact and exposes the creation fields', async () => {
    const user = userEvent.setup();
    companies = [{ id: 91, name: 'Aseguradora del Sur' }];
    workshop = { thirdPartyCompanyId: 91, claimReference: 'REF-1', processor: null, inspector: null };
    contacts = [{ id: 1, personId: 51, personName: 'Teresa Tramitadora', contactRoleCode: 'TRAMITADOR' }];
    people = { 51: { nombre: 'Teresa', apellido: 'Tramitadora', emailPrincipal: 'teresa@sur.test', telefonoPrincipal: '3415559999' } };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    await user.selectOptions(screen.getByLabelText('Tramitador/a'), '51');
    expect(screen.getByLabelText('Correo Tramitador/a')).toHaveValue('teresa@sur.test');
    expect(screen.getByLabelText('Teléfono Tramitador/a')).toHaveValue('3415559999');
    await user.selectOptions(screen.getByLabelText('Inspector/a'), '__new');
    expect(screen.getByLabelText('Nombre Inspector/a')).toBeInTheDocument();
    expect(screen.getByLabelText('Correo Inspector/a')).toBeInTheDocument();
  });

  it('renders Datos del siniestro immediately after Datos del seguro without technical IDs', () => {
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    const sections = screen.getAllByRole('heading', { level: 4 });
    expect(sections.map((section) => section.textContent)).toContain('Datos del siniestro');
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it('renders isolated Gestión del trámite documentation after the incident section', () => {
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    const docs = screen.getByLabelText('Documentación');
    expect(docs).toHaveAttribute('data-module', 'GESTION_TRAMITE');
    expect(docs).toHaveAttribute('data-origin', 'GESTION_TRAMITE');
  });

  it('renders server-calculated recovery amounts as read-only values', () => {
    recovery = { id: 7, minimumLaborAmount: 100, minimumPartsAmount: 200, finalPartsTotal: 80, amountToBillCompany: 300, finalAmountForWorkshop: 220 };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    expect(screen.getByLabelText('Mínimo mano de obra')).toHaveValue('100');
    expect(screen.getByLabelText('Mínimo repuestos')).toHaveValue('200');
    expect(screen.getByLabelText('Total final repuestos')).toHaveValue('80');
    expect(screen.getByLabelText('A facturar Cía.')).toHaveValue('300');
    expect(screen.getByLabelText('Final a favor Taller')).toHaveValue('220');
    expect(screen.getByLabelText('A facturar Cía.')).toHaveAttribute('readonly');
  });

  it('shows the authorization warning only outside shared fault', () => {
    recovery = { id: 7, opinionCode: 'PROCEDE', agreedAmount: 100, recoveryAmount: 50 };
    const { rerender } = render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.getByText(/Requiere autorización del administrador/)).toBeInTheDocument();

    recovery = { ...recovery, opinionCode: 'CULPA_COMPARTIDA' };
    rerender(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.queryByText(/Requiere autorización del administrador/)).not.toBeInTheDocument();
  });

  it('explains that repair stays managed by the associated folder when disabled', () => {
    recovery = { id: 7, baseCaseId: 42, baseFolderCode: 'CAR-042', enablesRepair: false };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.getByText(/La reparación se gestiona desde la carpeta asociada/)).toBeInTheDocument();
  });

  it('delegates the task agenda to Resumen when repair is disabled', () => {
    recovery = { id: 7, enablesRepair: false };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{ organizationId: 3, branchId: 5 }} />);

    expect(screen.queryByText('Agenda de tareas')).toBeNull();
  });

  it('omits hidden Lleva repuestos instead of overwriting its saved value', async () => {
    const user = userEvent.setup();
    recovery = { id: 7, includesParts: true, enablesRepair: false };
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    await user.click(screen.getAllByRole('button', { name: 'Guardar' })[0]);

    expect(mutations[0].mutate).toHaveBeenCalledWith(expect.not.objectContaining({ includesParts: expect.anything() }));
  });

  it('prevents native form submission so section saves do not reload the page', () => {
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    const form = document.getElementById('franchise-recovery-form');
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });

    form.dispatchEvent(submitEvent);

    expect(submitEvent.defaultPrevented).toBe(true);
  });

  it('renders obligation balances, application history, and the payment action without editable statuses', () => {
    recovery = { id: 7, enablesRepair: false };
    obligations = [{ id: 8, typeCode: 'REINTEGRO_A_CLIENTE', directionCode: 'PAGAR_A_CLIENTE', originalAmount: 100, outstandingAmount: 75, statusCode: 'ACTIVA', applications: [{ id: 12, movementId: 91, appliedAmount: 25, statusCode: 'APLICADA' }] }];
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);
    expect(screen.getByDisplayValue('Reintegro a cliente')).toHaveAttribute('readonly');
    expect(screen.getByDisplayValue('75')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Importe a aplicar 8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Paga el total' }));
    expect(screen.getByLabelText('Importe a aplicar 8')).toHaveValue(75);
    expect(screen.getByText('Movimiento #91')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Estado de cobro|Estado del reintegro/)).not.toBeInTheDocument();
  });

  it('requires confirmation before annulling an applied obligation payment', async () => {
    const user = userEvent.setup();
    obligations = [{ id: 8, typeCode: 'APORTE_CLIENTE_CULPA_COMPARTIDA', directionCode: 'COBRAR_A_CLIENTE', originalAmount: 100, outstandingAmount: 75, statusCode: 'ACTIVA', applications: [{ id: 12, movementId: 91, appliedAmount: 25, statusCode: 'APLICADA' }] }];
    render(<FranchiseRecoveryEditor caseId="7" caseDetail={{}} />);

    await user.click(screen.getByRole('button', { name: 'Anular' }));
    expect(screen.getByText(/¿Confirmás la anulación?/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar anulación' })).toBeInTheDocument();
  });
});
