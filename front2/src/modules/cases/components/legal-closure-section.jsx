import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createLegalExpense, createLegalRecoverable, deleteLegalExpense, deleteLegalRecoverable, getLegalExpenses, getLegalExpensesExportUrl, getLegalRecoverables, saveLegalCase, updateLegalExpense, updateLegalRecoverable } from '@/modules/cases/api/third-party-api';
import { DocumentsSection } from '@/modules/cases/components/documents-section';
import { readStoredAuth } from '@/shared/auth/session-storage';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { ShadcnCheckbox } from '@/shared/ui/shadcn-checkbox';
import { ShadcnSelect, ShadcnSelectContent, ShadcnSelectItem, ShadcnSelectTrigger, ShadcnSelectValue } from '@/shared/ui/shadcn-select';
import { Textarea } from '@/shared/ui/textarea';
import { useSaveLegalNotes } from '@/modules/cases/hooks/use-save-legal-notes';

const EMPTY_EXPENSE = { concept: '', amount: '', expenseDate: '', paidByCode: 'CLIENTE' };
const EMPTY_RECOVERABLE = { concept: '', amount: '', expectedPaymentDate: '', sumsToWorkshop: false, effectivePaymentDate: '' };
const CLOSURE_CODES = ['PENDIENTE', 'CONCILIACION', 'SENTENCIA', 'DESISTIMIENTO'];
const money = (value) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(value || 0));

export const LegalClosureSection = ({ caseId, legal, legalUnavailable = false }) => {
  const queryClient = useQueryClient();
  const saveNotes = useSaveLegalNotes(caseId);
  const [closure, setClosure] = useState({ closedByCode: 'PENDIENTE', legalCloseDate: '', totalProceedsAmount: '', closingNotes: '' });
  const [expense, setExpense] = useState(EMPTY_EXPENSE);
  const [recoverable, setRecoverable] = useState(EMPTY_RECOVERABLE);
  const [editingExpense, setEditingExpense] = useState(null);
  const [editingRecoverable, setEditingRecoverable] = useState(null);
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [recoverableDialogOpen, setRecoverableDialogOpen] = useState(false);
  const expensesQuery = useQuery({ queryKey: ['cases', String(caseId), 'legal-expenses'], queryFn: () => getLegalExpenses(caseId), enabled: Boolean(legal) });
  const recoverablesQuery = useQuery({ queryKey: ['cases', String(caseId), 'legal-recoverables'], queryFn: () => getLegalRecoverables(caseId), enabled: Boolean(legal) });
  useEffect(() => { setClosure({ closedByCode: legal?.closedByCode ?? 'PENDIENTE', legalCloseDate: legal?.legalCloseDate ?? '', totalProceedsAmount: legal?.totalProceedsAmount ?? '', closingNotes: legal?.closingNotes ?? '' }); }, [legal]);
  const refresh = async (key) => { await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), key] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'financial-movements'] }); };
  const expenseMutation = useMutation({ mutationFn: () => editingExpense ? updateLegalExpense(caseId, editingExpense, { ...expense, amount: Number(expense.amount) }) : createLegalExpense(caseId, { ...expense, amount: Number(expense.amount) }), onSuccess: async () => { await refresh('legal-expenses'); setExpense(EMPTY_EXPENSE); setEditingExpense(null); setExpenseDialogOpen(false); }, onError: (error) => toast.error(error.message) });
  const deleteExpenseMutation = useMutation({ mutationFn: (id) => deleteLegalExpense(caseId, id), onSuccess: () => refresh('legal-expenses'), onError: (error) => toast.error(error.message) });
  const recoverableMutation = useMutation({
    mutationFn: () => {
      const payload = { ...recoverable, concept: recoverable.concept.trim(), amount: Number(recoverable.amount), expectedPaymentDate: recoverable.expectedPaymentDate || null, effectivePaymentDate: recoverable.effectivePaymentDate || null };
      return editingRecoverable ? updateLegalRecoverable(caseId, editingRecoverable, payload) : createLegalRecoverable(caseId, payload);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['cases', String(caseId), 'legal-recoverables'], (items = []) => items.some((item) => item.id === saved.id)
        ? items.map((item) => item.id === saved.id ? saved : item)
        : [...items, saved]);
      setRecoverable(EMPTY_RECOVERABLE);
      setEditingRecoverable(null);
      setRecoverableDialogOpen(false);
      // The first rubro can create the expediente; refresh it to enable the list query.
      if (!legal) void queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'legal'] });
      void refresh('legal-recoverables');
    },
    onError: (error) => toast.error(error.message),
  });
  const deleteRecoverableMutation = useMutation({ mutationFn: (id) => deleteLegalRecoverable(caseId, id), onSuccess: () => refresh('legal-recoverables'), onError: (error) => toast.error(error.message) });
  const definitive = closure.closedByCode !== 'PENDIENTE';
  const saveClosure = async () => {
    if (legalUnavailable || saveNotes.isPending) return;
    const amount = closure.totalProceedsAmount === '' ? null : Number(closure.totalProceedsAmount);
    const closureChanged = closure.closedByCode !== (legal?.closedByCode ?? 'PENDIENTE')
      || (closure.legalCloseDate || null) !== (legal?.legalCloseDate ?? null)
      || amount !== (legal?.totalProceedsAmount == null ? null : Number(legal.totalProceedsAmount));
    if (!closureChanged) {
      saveNotes.mutate({ closingNotes: closure.closingNotes });
      return;
    }
    if (definitive && (!closure.legalCloseDate || !closure.totalProceedsAmount)) {
      toast.error('Fecha e importe total son obligatorios para el cierre definitivo.');
      return;
    }
    try {
      const saved = await saveLegalCase(caseId, { ...legal, ...closure, legalCloseDate: closure.legalCloseDate || null, totalProceedsAmount: amount });
      queryClient.setQueryData(['cases', String(caseId), 'legal'], saved);
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'legal'] });
      toast.success('Cierre guardado.');
    } catch (error) {
      toast.error(error.message || 'No se pudo guardar el cierre.');
    }
  };
  const exportExpenses = async () => { const token = readStoredAuth()?.accessToken; if (!token) { toast.error('No hay sesión activa.'); return; } try { const response = await fetch(`/api/v1${getLegalExpensesExportUrl(caseId)}`, { headers: { Authorization: `Bearer ${token}` } }); if (!response.ok) throw new Error(); const link = document.createElement('a'); link.href = URL.createObjectURL(await response.blob()); link.download = `erogaciones-legales-${caseId}.xlsx`; link.click(); URL.revokeObjectURL(link.href); } catch { toast.error('No se pudo descargar la planilla de gastos.'); } };
  return <section className="rounded-3xl border border-border/70 bg-card p-5"><h4 className="text-sm font-semibold">Cierre, gastos y rubros</h4><section className="mt-5 rounded-2xl border border-border/60 bg-background/50 p-4" aria-label="Planilla de gastos"><div className="flex flex-wrap items-center justify-between gap-3"><h5 className="font-semibold">Planilla de gastos</h5><div className="flex gap-2"><Button size="sm" onClick={() => { setExpense(EMPTY_EXPENSE); setEditingExpense(null); setExpenseDialogOpen(true); }}><Plus className="mr-1.5 h-3.5 w-3.5" />Agregar gasto</Button><Button size="sm" variant="outline" onClick={exportExpenses}><Download className="mr-1.5 h-3.5 w-3.5" />Exportar Excel</Button></div></div><Table headers={['Concepto', 'Monto', 'Fecha', 'Abonó', 'Acciones']}>{(expensesQuery.data ?? []).map((item) => <tr key={item.id}><td>{item.concept}</td><td>{money(item.amount)}</td><td>{item.expenseDate}</td><td>{item.paidByCode}</td><td><Button size="sm" variant="ghost" aria-label={`Editar gasto ${item.concept}`} onClick={() => { setEditingExpense(item.id); setExpense({ concept: item.concept, amount: String(item.amount), expenseDate: item.expenseDate, paidByCode: item.paidByCode }); setExpenseDialogOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" aria-label={`Eliminar gasto ${item.concept}`} onClick={() => deleteExpenseMutation.mutate(item.id)}><Trash2 className="h-3.5 w-3.5" /></Button></td></tr>)}</Table><div className="mt-6 border-t border-border/70 pt-6" aria-label="Datos de cierre"><div className="flex items-center justify-between"><h5 className="text-sm font-medium">Datos de cierre</h5><Button size="sm" onClick={saveClosure}><Save className="mr-1.5 h-3.5 w-3.5" />Guardar cierre</Button></div><div className="mt-3 grid gap-3 md:grid-cols-3"><Field label="Cierre por"><CodeSelect ariaLabel="Cierre por" value={closure.closedByCode} options={CLOSURE_CODES} onValueChange={(closedByCode) => setClosure((value) => ({ ...value, closedByCode }))} /></Field>{definitive ? <><Field label="Fecha de cierre"><Input aria-label="Fecha de cierre" type="date" value={closure.legalCloseDate} onChange={(event) => setClosure((value) => ({ ...value, legalCloseDate: event.target.value }))} /></Field><Field label="Importe total"><Input aria-label="Importe total" type="number" min="0" value={closure.totalProceedsAmount} onChange={(event) => setClosure((value) => ({ ...value, totalProceedsAmount: event.target.value }))} /></Field></> : null}</div></div></section><section className="mt-8 border-t border-border/70 pt-8" aria-label="Detalle de rubros"><div className="rounded-2xl border border-border/60 bg-background/50 p-4"><div className="flex items-center justify-between gap-3"><h5 className="font-semibold">Detalle de rubros</h5><Button size="sm" onClick={() => { setRecoverable(EMPTY_RECOVERABLE); setEditingRecoverable(null); setRecoverableDialogOpen(true); }}><Plus className="mr-1.5 h-3.5 w-3.5" />Agregar rubro</Button></div><Table headers={['Concepto', 'Monto', 'Pago previsto', 'Suma Taller', 'Pago efectivo', 'Movimiento', 'Acciones']}>{(recoverablesQuery.data ?? []).map((item) => <tr key={item.id}><td>{item.concept}</td><td>{money(item.amount)}</td><td>{item.expectedPaymentDate || '—'}</td><td>{item.sumsToWorkshop ? 'Sí' : 'No'}</td><td>{item.effectivePaymentDate || 'Pendiente'}</td><td>{item.financialMovementId ? `#${item.financialMovementId}` : '—'}</td><td><Button size="sm" variant="ghost" aria-label={`Editar rubro ${item.concept}`} onClick={() => { setEditingRecoverable(item.id); setRecoverable({ concept: item.concept, amount: String(item.amount), expectedPaymentDate: item.expectedPaymentDate ?? '', sumsToWorkshop: Boolean(item.sumsToWorkshop), effectivePaymentDate: item.effectivePaymentDate ?? '' }); setRecoverableDialogOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" aria-label={`Eliminar rubro ${item.concept}`} onClick={() => deleteRecoverableMutation.mutate(item.id)}><Trash2 className="h-3.5 w-3.5" /></Button></td></tr>)}</Table></div></section><section className="mt-8 border-t border-border/70 pt-8" aria-label="Anotaciones"><Textarea className="min-h-20" placeholder="Anotaciones de cierre" value={closure.closingNotes} onChange={(event) => setClosure((value) => ({ ...value, closingNotes: event.target.value }))} /></section><section className="mt-8 border-t border-border/70 pt-8" aria-label="Documentación de cierre"><DocumentsSection caseId={caseId} moduleCode="LEGAL" includeHistorical={false} showCompleteAction={false} title="Documentación de cierre" categoryCodes={new Set(['CIERRE_LEGAL'])} collapsible /></section><Dialog open={expenseDialogOpen} onClose={() => { setExpenseDialogOpen(false); setExpense(EMPTY_EXPENSE); setEditingExpense(null); }} title={editingExpense ? 'Editar gasto' : 'Agregar gasto'} description="Registrá una erogación vinculada al expediente."><ExpenseForm value={expense} setValue={setExpense} editing={editingExpense} onSave={() => expenseMutation.mutate()} onCancel={() => { setExpenseDialogOpen(false); setExpense(EMPTY_EXPENSE); setEditingExpense(null); }} /></Dialog><Dialog open={recoverableDialogOpen} onClose={() => { setRecoverableDialogOpen(false); setRecoverable(EMPTY_RECOVERABLE); setEditingRecoverable(null); }} title={editingRecoverable ? 'Editar rubro' : 'Agregar rubro'} description="Registrá un rubro recuperable del expediente."><RecoverableForm value={recoverable} setValue={setRecoverable} editing={editingRecoverable} onSave={() => recoverableMutation.mutate()} onCancel={() => { setRecoverableDialogOpen(false); setRecoverable(EMPTY_RECOVERABLE); setEditingRecoverable(null); }} /></Dialog></section>;
};

const Field = ({ label, children }) => <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"><span className="mb-1 block">{label}</span>{children}</label>;
const Table = ({ headers, children }) => <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr>{headers.map((header) => <th className="p-2 text-left" key={header}>{header}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
const ExpenseForm = ({ value, setValue, editing, onSave, onCancel }) => <div className="space-y-4"><div className="grid gap-3 md:grid-cols-2"><Input aria-label="Concepto de gasto" placeholder="Concepto" value={value.concept} onChange={(event) => setValue((current) => ({ ...current, concept: event.target.value }))} /><Input aria-label="Monto de gasto" type="number" min="0.01" placeholder="Monto" value={value.amount} onChange={(event) => setValue((current) => ({ ...current, amount: event.target.value }))} /><Input aria-label="Fecha de gasto" type="date" value={value.expenseDate} onChange={(event) => setValue((current) => ({ ...current, expenseDate: event.target.value }))} /><CodeSelect ariaLabel="Abonó gasto" value={value.paidByCode} options={['CLIENTE', 'ABOGADO']} onValueChange={(paidByCode) => setValue((current) => ({ ...current, paidByCode }))} /></div><div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={onCancel}>Cancelar</Button><Button size="sm" onClick={onSave} disabled={!value.concept || Number(value.amount) <= 0 || !value.expenseDate}>{editing ? 'Guardar cambios' : 'Agregar gasto'}</Button></div></div>;
const RecoverableForm = ({ value, setValue, editing, onSave, onCancel }) => <div className="space-y-4"><div className="grid gap-3 md:grid-cols-2"><Input aria-label="Concepto de rubro" placeholder="Concepto" value={value.concept} onChange={(event) => setValue((current) => ({ ...current, concept: event.target.value }))} /><Input aria-label="Monto de rubro" type="number" min="0.01" placeholder="Monto" value={value.amount} onChange={(event) => setValue((current) => ({ ...current, amount: event.target.value }))} /><Input aria-label="Fecha pago prevista" type="date" value={value.expectedPaymentDate} onChange={(event) => setValue((current) => ({ ...current, expectedPaymentDate: event.target.value }))} /><Input aria-label="Fecha pago efectivo" type="date" value={value.effectivePaymentDate} onChange={(event) => setValue((current) => ({ ...current, effectivePaymentDate: event.target.value }))} /><label className="flex items-center gap-2 text-sm"><ShadcnCheckbox aria-label="Suma al taller rubro" checked={value.sumsToWorkshop} onCheckedChange={(sumsToWorkshop) => setValue((current) => ({ ...current, sumsToWorkshop: sumsToWorkshop === true }))} />Suma Taller</label></div><div className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={onCancel}>Cancelar</Button><Button size="sm" onClick={onSave} disabled={!value.concept || Number(value.amount) <= 0}>{editing ? 'Guardar cambios' : 'Agregar rubro'}</Button></div></div>;
const CodeSelect = ({ ariaLabel, value, options, onValueChange }) => <ShadcnSelect value={value} onValueChange={onValueChange}><ShadcnSelectTrigger aria-label={ariaLabel}><ShadcnSelectValue /></ShadcnSelectTrigger><ShadcnSelectContent>{options.map((option) => <ShadcnSelectItem key={option} value={option}>{option}</ShadcnSelectItem>)}</ShadcnSelectContent></ShadcnSelect>;
