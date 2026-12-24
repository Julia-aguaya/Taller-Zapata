import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createProvider } from '@/modules/cases/api/providers-api';
import { Dialog } from '@/shared/ui/dialog';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

const emptyForm = { name: '', phone: '', email: '' };

export const ProviderCreateDialog = ({ open, onClose, onCreated }) => {
  const client = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const mutation = useMutation({
    mutationFn: createProvider,
    onSuccess: (provider) => {
      onCreated?.(provider);
      setForm(emptyForm);
      onClose();
      void client.invalidateQueries({ queryKey: ['providers'] });
    },
  });
  const close = () => {
    if (mutation.isPending) return;
    setForm(emptyForm);
    mutation.reset();
    onClose();
  };
  const submit = (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name || mutation.isPending) return;
    mutation.mutate({ name, phone: form.phone.trim() || null, email: form.email.trim() || null });
  };
  return (
    <Dialog open={open} onClose={close} title="Crear proveedor global" description="El proveedor quedará disponible para futuras comparaciones.">
      <form onSubmit={submit} aria-busy={mutation.isPending}>
        <fieldset disabled={mutation.isPending} className="space-y-4">
          <div><Label htmlFor="provider-create-name">Nombre</Label><Input id="provider-create-name" data-dialog-initial-focus value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required /></div>
          <div><Label htmlFor="provider-create-phone">Teléfono</Label><Input id="provider-create-phone" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} /></div>
          <div><Label htmlFor="provider-create-email">Email</Label><Input id="provider-create-email" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} /></div>
          {mutation.isError ? <p role="alert" className="text-sm text-destructive">{mutation.error.message || 'No se pudo crear el proveedor.'}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>Cancelar</Button>
            <Button type="submit" disabled={mutation.isPending || !form.name.trim()}>{mutation.isPending ? 'Guardando…' : 'Crear proveedor'}</Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
};
