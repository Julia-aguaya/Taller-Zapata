import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { RecoveryInjuryClaimants } from './recovery-injury-claimants';

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), request: vi.fn() }));
vi.mock('@/modules/cases/api/third-party-api', () => ({
  getLegalInjuredParties: api.list, createLegalInjuredParty: api.create, updateLegalInjuredParty: vi.fn(), deleteLegalInjuredParty: vi.fn(),
}));
vi.mock('@/shared/api/http-client', () => ({ requestJson: api.request }));

const people = [{ personId: 7, displayName: 'Ana Titular', caseRoleCode: 'TITULAR' }, { personId: 8, displayName: 'Otro cliente', caseRoleCode: 'CLIENTE' }];
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RecoveryInjuryClaimants caseId={42} people={people} legalSaved /></QueryClientProvider>);
let saved;
beforeEach(() => {
  saved = [];
  vi.clearAllMocks();
  api.list.mockImplementation(async () => saved);
  api.create.mockImplementation(async (_, payload) => {
    const item = { id: saved.length + 1, ...payload };
    saved = [...saved, item];
    return item;
  });
  api.request.mockImplementation(async (url) => url === '/persons/7'
    ? { nombre: 'Ana', apellido: 'Titular', numeroDocumento: '30111222' }
    : [{ calle: 'San Martín', numero: '100', principal: true }]);
});

it('links a Titular without loading manually, saves Otro separately, and lists both after reopening', async () => {
  const first = open();
  fireEvent.click(screen.getByRole('button', { name: 'Agregar reclamante' }));
  fireEvent.change(screen.getByLabelText('Lesionado es'), { target: { value: 'OTRO' } });
  fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'No enviar' } });
  fireEvent.change(screen.getByLabelText('Lesionado es'), { target: { value: 'TITULAR_REGISTRAL' } });
  expect(screen.queryByLabelText('Nombres')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Domicilio')).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Otro cliente' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Guardar reclamante' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Persona vinculada'), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar reclamante' }));
  const addAnother = await screen.findByRole('button', { name: 'Agregar otro' });
  expect(screen.queryByLabelText('Lesionado es')).not.toBeInTheDocument();
  expect(api.create).toHaveBeenNthCalledWith(1, 42, expect.objectContaining({ lesionadoEsCode: 'TITULAR_REGISTRAL', personId: 7, firstName: 'Ana', address: 'San Martín, 100' }));
  expect(screen.getByText('San Martín, 100')).toBeInTheDocument();

  fireEvent.click(addAnother);
  fireEvent.change(screen.getByLabelText('Lesionado es'), { target: { value: 'OTRO' } });
  expect(screen.queryByLabelText('Persona vinculada')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'Bruno' } });
  fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Manual' } });
  fireEvent.change(screen.getByLabelText('Domicilio'), { target: { value: 'Otra calle 25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar reclamante' }));
  await waitFor(() => expect(api.create).toHaveBeenNthCalledWith(2, 42, expect.objectContaining({ lesionadoEsCode: 'OTRO', personId: null, firstName: 'Bruno', address: 'Otra calle 25' })));
  expect(await screen.findByText('Bruno Manual')).toBeInTheDocument();

  first.unmount();
  open();
  expect(await screen.findByText('Ana Titular')).toBeInTheDocument();
  expect(screen.getByText('Bruno Manual')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Reclamantes por lesiones' })).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.queryByLabelText('Lesionado es')).not.toBeInTheDocument();
});

it('shows the API error without discarding the claimant draft', async () => {
  api.create.mockRejectedValueOnce(new Error('[409] No se pudo guardar el reclamante'));
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Agregar reclamante' }));
  fireEvent.change(screen.getByLabelText('Lesionado es'), { target: { value: 'OTRO' } });
  fireEvent.change(screen.getByLabelText('Nombres'), { target: { value: 'Bruno' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar reclamante' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el reclamante');
  expect(screen.getByLabelText('Nombres')).toHaveValue('Bruno');
  expect(screen.getByRole('button', { name: 'Guardar reclamante' })).toBeEnabled();
});
