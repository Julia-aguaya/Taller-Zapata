import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLegalInjuredParty, deleteLegalInjuredParty, getLegalInjuredParties, updateLegalInjuredParty } from '@/modules/cases/api/third-party-api';
import { requestJson } from '@/shared/api/http-client';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';

const fields = [
  ['lastName', 'Apellido'], ['firstName', 'Nombres'], ['documentNumber', 'DNI'],
  ['birthDate', 'Fecha de nacimiento', 'date'], ['address', 'Domicilio'],
  ['phone', 'Teléfono', 'tel'], ['email', 'Email', 'email'], ['profession', 'Profesión'],
];
const emptyDraft = { lesionadoEsCode: '', personId: '', civilStatusCode: 'NO_INFORMA', provesIncome: false, notes: '' };
const typeLabels = { TITULAR_REGISTRAL: 'Titular', OTRO: 'Otro', CLIENTE: 'Cliente' };
const civilStatuses = ['NO_INFORMA', 'SOLTERO', 'CASADO', 'VIUDO', 'DIVORCIADO'];
const optionalText = (value) => value?.trim() || null;
const selectClass = 'h-10 w-full rounded-xl border border-input bg-background px-3 text-sm';
const displayName = (item) => [item.firstName, item.lastName].filter(Boolean).join(' ') || item.fullName;

const linkedSnapshot = async (id, fallbackName) => {
  const [person, addresses] = await Promise.all([
    requestJson(`/persons/${id}`),
    requestJson(`/persons/${id}/addresses`),
  ]);
  const address = addresses?.find((item) => item.principal) ?? addresses?.[0];
  return {
    fullName: fallbackName || null,
    firstName: person.nombre ?? null,
    lastName: person.apellido ?? null,
    documentNumber: person.numeroDocumento ?? null,
    birthDate: person.fechaNacimiento ?? null,
    address: [address?.calle, address?.numero, address?.localidad, address?.provincia].filter(Boolean).join(', ') || null,
    civilStatusCode: person.estadoCivilCodigo ?? null,
    phone: person.telefonoPrincipal ?? null,
    email: person.emailPrincipal ?? null,
    profession: person.ocupacion ?? null,
  };
};

export const RecoveryInjuryClaimants = ({ caseId, people, legalSaved }) => {
  const client = useQueryClient();
  const key = ['cases', String(caseId), 'legal-injured'];
  const claimants = useQuery({ queryKey: key, queryFn: () => getLegalInjuredParties(caseId), enabled: legalSaved });
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const items = claimants.data ?? [];
  const manual = draft?.lesionadoEsCode === 'OTRO';
  const linked = draft?.lesionadoEsCode === 'TITULAR_REGISTRAL' || draft?.lesionadoEsCode === 'CLIENTE';
  const role = draft?.lesionadoEsCode === 'CLIENTE' ? 'CLIENTE' : 'TITULAR';
  const candidates = [...new Map(people.filter((item) => item.caseRoleCode === role).map((item) => [String(item.personId), item])).values()];
  const selected = linked ? candidates.find((item) => String(item.personId) === draft?.personId) : null;
  const canSave = manual ? Boolean(optionalText(draft.firstName) || optionalText(draft.lastName)) : Boolean(selected);
  const set = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const save = useMutation({
    mutationFn: async () => {
      const snapshot = manual
        ? { ...Object.fromEntries(fields.map(([field]) => [field, optionalText(draft[field])])), civilStatusCode: draft.civilStatusCode, fullName: null }
        : await linkedSnapshot(selected.personId, selected.displayName);
      const payload = { ...snapshot, lesionadoEsCode: draft.lesionadoEsCode, personId: manual ? null : selected.personId, provesIncome: Boolean(draft.provesIncome), notes: optionalText(draft.notes) };
      return editingId ? updateLegalInjuredParty(caseId, editingId, payload) : createLegalInjuredParty(caseId, payload);
    },
    onSuccess: (saved) => {
      client.setQueryData(key, (previous = []) => previous.some((item) => item.id === saved.id)
        ? previous.map((item) => item.id === saved.id ? saved : item)
        : [...previous, saved]);
      setDraft(null);
      setEditingId(null);
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
    },
  });
  const remove = useMutation({
    mutationFn: (id) => deleteLegalInjuredParty(caseId, id),
    onSuccess: (_, id) => {
      client.setQueryData(key, (previous = []) => previous.filter((item) => item.id !== id));
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
    },
  });
  const open = (item) => {
    save.reset();
    setEditingId(item?.id ?? null);
    setDraft(item ? { ...emptyDraft, ...item, lesionadoEsCode: item.lesionadoEsCode || 'OTRO', personId: item.personId ? String(item.personId) : '', firstName: item.firstName ?? (!item.personId ? item.fullName : '') ?? '' } : emptyDraft);
  };

  return <section aria-label="Reclamantes por lesiones" className="mt-4 border-t border-border/60 pt-4">
    <div className="flex items-center justify-between gap-2">
      <h5 className="text-sm font-semibold">Reclamantes por lesiones</h5>
      {legalSaved && !draft ? <Button type="button" variant="outline" size="sm" onClick={() => open()}>{items.length ? 'Agregar otro' : 'Agregar reclamante'}</Button> : null}
    </div>
    {!legalSaved ? <p className="mt-2 text-sm text-muted-foreground">Guardá el expediente con un reclamo que incluya lesiones para agregar reclamantes.</p> : null}
    {claimants.isError ? <p role="alert" className="mt-2 text-sm text-destructive">{claimants.error.message}</p> : null}
    {remove.isError ? <p role="alert" className="mt-2 text-sm text-destructive">{remove.error.message}</p> : null}
    <ul className="mt-3 space-y-2">
      {items.map((item) => <li key={item.id} className="rounded-xl border border-border/60 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p><strong>{displayName(item) || people.find((person) => person.personId === item.personId)?.displayName || 'Reclamante'}</strong> · {typeLabels[item.lesionadoEsCode] || 'Otro'}</p>
          <div className="flex gap-1"><Button type="button" size="sm" variant="ghost" disabled={Boolean(draft) || remove.isPending} onClick={() => open(item)}>Editar</Button><Button type="button" size="sm" variant="ghost" disabled={Boolean(draft) || remove.isPending} onClick={() => remove.mutate(item.id)}>Eliminar</Button></div>
        </div>
        <dl className="mt-2 grid gap-2 sm:grid-cols-2">
          {[...fields.slice(2).map(([field, label]) => [label, item[field]]), ['Estado civil', item.civilStatusCode], ['Acredita ingresos', item.provesIncome == null ? null : item.provesIncome ? 'Sí' : 'No'], ['Anotaciones', item.notes]].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </li>)}
    </ul>
    {draft ? <form className="mt-3" onSubmit={(event) => { event.preventDefault(); if (canSave && !save.isPending) save.mutate(); }}>
      <fieldset disabled={save.isPending} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Lesionado es<select className={selectClass} value={draft.lesionadoEsCode} onChange={(event) => setDraft({ ...emptyDraft, lesionadoEsCode: event.target.value })}>
          <option value="">Seleccionar…</option><option value="TITULAR_REGISTRAL">Titular</option><option value="OTRO">Otro</option>
          {draft.lesionadoEsCode === 'CLIENTE' ? <option value="CLIENTE">Cliente</option> : null}
        </select></label>
        {linked ? <label className="text-sm">Persona vinculada<select className={selectClass} value={draft.personId} onChange={(event) => set('personId', event.target.value)}>
          <option value="">Seleccionar…</option>{candidates.map((person) => <option key={person.personId} value={person.personId}>{person.displayName}</option>)}
        </select></label> : null}
        {linked && !candidates.length ? <p className="text-sm text-muted-foreground">No hay personas con ese rol vinculadas a la carpeta. Cargalas primero en Ficha técnica.</p> : null}
        {manual ? <>
          {fields.map(([field, label, type]) => <label key={field} className="text-sm">{label}<Input type={type || 'text'} value={draft[field] ?? ''} onChange={(event) => set(field, event.target.value)} /></label>)}
          <label className="text-sm">Estado civil<select className={selectClass} value={draft.civilStatusCode ?? 'NO_INFORMA'} onChange={(event) => set('civilStatusCode', event.target.value)}>{civilStatuses.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        </> : null}
        {manual || linked ? <>
          <label className="text-sm">Acredita ingresos<select className={selectClass} value={draft.provesIncome ? 'SI' : 'NO'} onChange={(event) => set('provesIncome', event.target.value === 'SI')}><option value="NO">No</option><option value="SI">Sí</option></select></label>
          <label className="text-sm">Anotaciones del reclamante<Textarea value={draft.notes ?? ''} onChange={(event) => set('notes', event.target.value)} /></label>
        </> : null}
      </fieldset>
      {save.isError ? <p role="alert" className="mt-2 text-sm text-destructive">{save.error.message}</p> : null}
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => { setDraft(null); setEditingId(null); }}>Cancelar</Button>
        <Button type="submit" size="sm" disabled={!canSave || save.isPending}>{save.isPending ? 'Guardando…' : 'Guardar reclamante'}</Button>
      </div>
    </form> : null}
  </section>;
};
