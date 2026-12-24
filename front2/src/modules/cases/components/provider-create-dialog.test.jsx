import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ProviderCreateDialog } from './provider-create-dialog';

const createProvider = vi.hoisted(() => vi.fn());
vi.mock('@/modules/cases/api/providers-api', () => ({ createProvider }));

it('keeps a failed provider form open, supports retry, and does not wait for the catalog refresh on success', async () => {
  const client = new QueryClient();
  const onCreated = vi.fn();
  const onClose = vi.fn();
  const provider = { id: 11, name: 'Repuestos del Sur' };
  let finishSave;
  vi.spyOn(client, 'invalidateQueries').mockImplementation(() => new Promise(() => {}));
  createProvider.mockRejectedValueOnce(new Error('No hay conexión')).mockImplementationOnce(() => new Promise((resolve) => { finishSave = resolve; }));
  render(<QueryClientProvider client={client}><ProviderCreateDialog open onClose={onClose} onCreated={onCreated} /></QueryClientProvider>);

  const input = screen.getByLabelText('Nombre');
  fireEvent.change(input, { target: { value: provider.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear proveedor' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
  expect(onClose).not.toHaveBeenCalled();
  expect(input).toHaveValue(provider.name);

  fireEvent.click(screen.getByRole('button', { name: 'Crear proveedor' }));
  expect(await screen.findByRole('button', { name: 'Guardando…' })).toBeDisabled();
  expect(input).toBeDisabled();
  finishSave(provider);
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(provider));
  expect(onClose).toHaveBeenCalledOnce();
  expect(createProvider).toHaveBeenLastCalledWith({ name: provider.name, phone: null, email: null }, expect.anything());
});
