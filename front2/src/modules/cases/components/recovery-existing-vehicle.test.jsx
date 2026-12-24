import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ThirdPartyWorkshopIncidentSection } from './third-party-workshop-editor';

const api = vi.hoisted(() => ({ request: vi.fn(), search: vi.fn(), create: vi.fn(), load: vi.fn(), link: vi.fn() }));
vi.mock('@/shared/api/http-client', () => ({ requestJson: api.request }));
vi.mock('@/modules/cases/api/new-case-api', async (original) => ({ ...await original(), searchVehicles: api.search, createVehicle: api.create }));
vi.mock('@/modules/cases/api/third-party-api', async (original) => ({ ...await original(), getThirdPartyWorkshop: api.load, saveThirdPartyWorkshop: api.link, getCasePersons: vi.fn().mockResolvedValue([]) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const existing = { id: 11, plate: 'XY987ZA', brandText: 'Ford', modelText: 'Focus' };
let workshop;
const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ThirdPartyWorkshopIncidentSection caseId="42" reuseRegisteredVehicle /></QueryClientProvider>);
beforeEach(() => {
  vi.resetAllMocks();
  workshop = { thirdPartyCompanyId: 2, claimReference: 'RECUPERO' };
  api.load.mockImplementation(async () => workshop);
  api.link.mockImplementation(async (_, payload) => { workshop = { ...workshop, ...payload }; return workshop; });
  api.request.mockImplementation(async (url) => url === '/vehicles/11' ? existing : {});
});

it('asks for explicit selection, links the existing vehicle, and reopens without writing to its record', async () => {
  api.search.mockResolvedValue([existing]);
  const first = open();
  fireEvent.change(screen.getByLabelText('Dominio del tercero'), { target: { value: 'xy 987-za' } });
  const option = await screen.findByRole('button', { name: /Usar vehículo existente.*XY987ZA/ });
  expect(api.search).toHaveBeenCalledWith({ plate: 'xy 987-za' });
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();

  fireEvent.click(option);
  expect(screen.getByLabelText('Marca')).toHaveValue('Ford');
  expect(screen.getByLabelText('Marca')).toHaveAttribute('readonly');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(api.link).toHaveBeenCalledWith('42', expect.objectContaining({ thirdPartyVehicleId: 11, claimReference: 'RECUPERO' })));
  first.unmount();
  open();
  await waitFor(() => expect(screen.getByLabelText('Dominio del tercero')).toHaveValue('XY987ZA'));
  expect(api.create).not.toHaveBeenCalled();
  expect(api.request).not.toHaveBeenCalledWith('/vehicles/11', expect.objectContaining({ method: 'PUT' }));
  expect(api.link.mock.calls.every(([id]) => id === '42')).toBe(true);
});

it('does not create or link when the user cannot search that domain', async () => {
  api.search.mockRejectedValue(new Error('[403] No tenés permisos.'));
  open();
  fireEvent.change(screen.getByLabelText('Dominio del tercero'), { target: { value: 'XY987ZA' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('[403] No tenés permisos.');
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  expect(api.create).not.toHaveBeenCalled();
  expect(api.link).not.toHaveBeenCalled();
});
