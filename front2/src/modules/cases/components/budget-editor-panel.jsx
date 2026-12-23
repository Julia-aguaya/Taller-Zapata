import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, FileDown, ImagePlus, Plus, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { closeCaseBudget, decideParticularBudget, generateCaseBudget, upsertCaseBudget } from '@/modules/cases/api/budget-api';
import { BudgetComparisonPanel } from '@/modules/cases/components/budget-comparison-panel';
import { createBudgetActionType, getBudgetCatalogs } from '@/modules/cases/api/budget-catalogs-api';
import { requestJson } from '@/shared/api/http-client';
import { uploadFileResumably } from '@/modules/cases/api/resumable-file-upload-api';
import { randomUuid } from '@/shared/lib/uuid';
import { useSession } from '@/modules/auth/providers/session-provider';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { ProviderSelector, providerPayload } from '@/modules/cases/components/provider-selector';
import { syncPartsFromBudget, syncWorkshopReplacementParts } from '@/modules/cases/api/parts-api';
import { useBatchFileUpload } from '@/shared/hooks/use-batch-file-upload';
import { BatchFileUploadStatus } from '@/shared/ui/batch-file-upload-status';

const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 });
const fmt = (v) => (v == null ? '-' : currency.format(v));
const yesNoAV = ['NO', 'SI', 'A/V'];
const emptyOptions = [];
export const BUDGET_GENERATION_TIMEOUT_MS = 30_000;
const budgetGenerationStorageKey = (caseId) => `front2.budget-generation.v1.${caseId}`;
const replacementDecisionCodes = new Set(['DEBE_REEMPLAZARSE', 'PUEDE_REPARARSE', 'REEMPLAZAR', 'REPARAR', 'PULIR']);
const isReplacementAction = (actionCode) => actionCode?.trim().toUpperCase().startsWith('REEMPLAZAR');
const hasReplacementDecision = (decisionCode) => replacementDecisionCodes.has(decisionCode?.trim().toUpperCase());
const replacementDecisionLabel = (option) => {
  const code = option.code?.trim().toUpperCase();
  if (code === 'DEBE_REEMPLAZARSE' || code === 'REEMPLAZAR') return 'Reemplazar';
  if (code === 'PUEDE_REPARARSE' || code === 'REPARAR' || code === 'PULIR') return 'No reemplazar';
  if (code === 'A_VERIFICAR') return 'Pendiente: definí Reemplazar o No reemplazar';
  return option.name;
};

const createEmptyItem = (visualOrder = 1) => ({
  id: null, visualOrder, affectedPiece: '', taskCode: '',
  damageLevelCode: '', partDecisionCode: '', actionCode: '', requiresReplacement: false,
  partValue: '0', estimatedHours: '0', laborAmount: '0', active: true, providerId: null, providerSnapshot: null,
});

const toItemState = (item) => ({
  id: item.id, visualOrder: item.visualOrder, affectedPiece: item.affectedPiece || '',
  taskCode: item.taskCode ?? '', damageLevelCode: item.damageLevelCode ?? '',
  partDecisionCode: item.partDecisionCode || '', actionCode: item.actionCode || '',
  requiresReplacement: Boolean(item.requiresReplacement),
  partValue: item.partValue?.toString?.() || '0', estimatedHours: item.estimatedHours?.toString?.() || '0',
  laborAmount: item.laborAmount?.toString?.() || '0', active: item.active ?? true, providerId: item.providerId || null, providerSnapshot: item.providerSnapshot || null,
});

const toDecimal = (v) => { const p = Number(v); return Number.isFinite(p) ? p : 0; };
const requireRelationId = (relationId) => {
  const normalizedId = Number(relationId);
  if (!Number.isInteger(normalizedId) || normalizedId <= 0) {
    throw new Error('No se puede desvincular el documento porque falta el identificador de la relación. Recargá la carpeta e intentá nuevamente.');
  }
  return normalizedId;
};

export const withBudgetDocumentRelation = (document, relation, blobUrl = null) => ({
  ...document,
  relationId: relation.relationId,
  blobUrl,
});

export const BudgetEditorPanel = ({ caseId, budget, caseDetail, workshopInfo, onSaved }) => {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const catalogsQuery = useQuery({ queryKey: ['budget', 'catalogs'], queryFn: getBudgetCatalogs });
  const damageOptions = catalogsQuery.data?.damageLevelCodes ?? emptyOptions;
  const taskOptions = catalogsQuery.data?.taskCodes ?? emptyOptions;
  const decisionOptions = catalogsQuery.data?.partDecisionCodes ?? emptyOptions;
  const actionOptions = catalogsQuery.data?.actionCodes ?? emptyOptions;

  const toHeaderState = useMemo(() => (budget) => ({
    budgetDate: budget?.budgetDate || new Date().toISOString().slice(0, 10),
    laborWithoutVat: budget?.laborWithoutVat?.toString?.() || '0',
    partsTotal: budget?.partsTotal?.toString?.() || '0',
    estimatedDays: budget?.estimatedDays?.toString?.() || '3',
    minimumCloseAmount: budget?.minimumCloseAmount?.toString?.() || '0',
    observations: budget?.observations || '',
    authorizedByName: budget?.authorizedByName || session?.user?.displayName || '',
    interestedName: budget?.interestedName || caseDetail?.principalCustomerName || '',
    benchStraighteningApplies: budget?.benchStraighteningApplies ? 'SI' : 'NO',
    benchStraighteningDetail: budget?.benchStraighteningDetail || '',
    alignmentApplies: budget?.alignmentApplies ? 'SI' : 'NO',
    alignmentDetail: budget?.alignmentDetail || '',
    balancingApplies: budget?.balancingApplies ? 'SI' : 'NO',
    balancingDetail: budget?.balancingDetail || '',
    glassReplacementApplies: budget?.glassReplacementApplies ? 'SI' : 'NO',
    glassReplacementDetail: budget?.glassReplacementDetail || '',
    electricalWorkApplies: budget?.electricalWorkApplies ? 'SI' : 'NO',
    electricalDetail: budget?.electricalDetail || '',
    mechanicalWorkApplies: budget?.mechanicalWorkApplies ? 'SI' : 'NO',
    mechanicalWorkCode: budget?.mechanicalWorkCode || '',
    quotedPartsDate: budget?.quotedPartsDate || new Date().toISOString().slice(0, 10),
    quotedPartsSupplier: budget?.quotedPartsSupplier || '',
    providerId: budget?.providerId || null,
  }), [session, caseDetail]);

  const [header, setHeader] = useState(() => toHeaderState(budget));
  const [items, setItems] = useState(() => (budget?.items?.some((item) => item.active !== false) ? budget.items.filter((item) => item.active !== false).map(toItemState) : [createEmptyItem(1)]));
  const [activeTab, setActiveTab] = useState('content');
  const [comparisonAnnouncement, setComparisonAnnouncement] = useState('');
  const [actionItemIndex, setActionItemIndex] = useState(null);
  const [newActionName, setNewActionName] = useState('');
  const [actionCreationError, setActionCreationError] = useState('');
  const [decisionForm, setDecisionForm] = useState({ decisionCode: 'ACEPTADO', acceptanceTypeCode: 'TOTAL', includesVat: true, agreedAmount: '', observation: '' });
  const comparisonHeadingRef = useRef(null);
  const saveSubmittingRef = useRef(false);
  const workshopPartsSubmittingRef = useRef(false);
  const generationAttemptRef = useRef(null);
  const generationTimeoutRef = useRef(null);
  const canViewComparison = session?.authorities?.includes('presupuesto.ver') ?? false;
  const canManageActionCatalog = session?.authorities?.includes('presupuesto.catalogo.gestionar') ?? false;
  const canViewProviders = session?.authorities?.includes('proveedor.ver') ?? false;
  const canUploadBudgetDocuments = (session?.authorities?.includes('documento.subir') ?? false) && (session?.authorities?.includes('documento.relacionar') ?? false);
  const isThirdPartyWorkshop = caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS';
  const isParticular = caseDetail?.caseTypeCode === 'PARTICULAR';
  const tabIds = canViewComparison ? ['content', 'comparison'] : ['content'];
  const moveTab = (nextTab) => {
    setActiveTab(nextTab);
    window.setTimeout(() => document.getElementById(`budget-tab-${nextTab}`)?.focus(), 0);
  };

  useEffect(() => { setHeader(toHeaderState(budget)); setItems(budget?.items?.some((item) => item.active !== false) ? budget.items.filter((item) => item.active !== false).map(toItemState) : [createEmptyItem(1)]); }, [budget, toHeaderState]);

  const normalizedItems = useMemo(() => items, [items]);
  const incompleteLines = useMemo(() => normalizedItems.filter((i) => !i.affectedPiece?.trim() || !i.actionCode?.trim() || !i.damageLevelCode?.trim()), [normalizedItems]);
  const pendingReplacementItems = useMemo(() => normalizedItems.filter((item) => item.active !== false && isReplacementAction(item.actionCode) && !hasReplacementDecision(item.partDecisionCode)), [normalizedItems]);
  const hasIncompleteLines = incompleteLines.length > 0;
  const lastLineIncomplete = items.length > 0 && incompleteLines.some((i) => i.visualOrder === items.at(-1).visualOrder);

  const partsSum = normalizedItems.reduce((s, i) => s + toDecimal(i.partValue), 0);
  const laborWithoutVat = toDecimal(header.laborWithoutVat);
  const laborWithVat = laborWithoutVat * 1.21;

  const invalidateWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['cases'] }),
      queryClient.invalidateQueries({ queryKey: ['cases', String(caseId)] }),
      queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] }),
      queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'parts'] }),
      queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'insurance-processing'] }),
      queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'third-party'] }),
      queryClient.invalidateQueries({ queryKey: ['panel'] }),
    ]);
    await onSaved?.();
  };

  const selectActionType = (action) => {
    if (actionItemIndex != null) updateItem(setItems, actionItemIndex, 'actionCode', action.code);
    setNewActionName('');
    setActionCreationError('');
    setActionItemIndex(null);
    queryClient.setQueryData(['budget', 'catalogs'], (current) => {
      if (!current) return current;
      const actionCodes = [...(current.actionCodes ?? []).filter((item) => item.code !== action.code), action]
        .sort((left, right) => left.name.localeCompare(right.name));
      return { ...current, actionCodes };
    });
  };

  const createActionTypeMutation = useMutation({
    mutationFn: () => createBudgetActionType(newActionName),
    onSuccess: (action) => {
      selectActionType(action);
      toast.success(`Tipo de acción “${action.name}” agregado y seleccionado.`);
    },
    onError: (error) => {
      const existingAction = error.payload?.data?.budgetAction;
      if (existingAction) {
        selectActionType(existingAction);
        toast.message(`El tipo de acción “${existingAction.name}” ya existía. Lo seleccionamos.`);
        return;
      }
      setActionCreationError(error.message || 'No se pudo guardar el tipo de acción. Revisá tu conexión e intentá nuevamente.');
    },
  });

  const openActionCreation = (index) => {
    setActionItemIndex(index);
    setNewActionName('');
    setActionCreationError('');
  };

  const buildBudgetPayload = (itemsToSave, closeAfterSave) => {
      const payload = {
        budgetDate: header.budgetDate, reportStatusCode: closeAfterSave ? 'CERRADO' : 'BORRADOR',
        laborWithoutVat, vatRate: null, partsTotal: itemsToSave.reduce((sum, item) => sum + toDecimal(item.partValue), 0),
        estimatedDays: Number.parseInt(header.estimatedDays || '0', 10) || 0,
        minimumCloseAmount: toDecimal(header.minimumCloseAmount), observations: header.observations || null,
        authorizedByName: header.authorizedByName || null, interestedName: header.interestedName || null,
        benchStraighteningApplies: header.benchStraighteningApplies === 'SI', benchStraighteningDetail: header.benchStraighteningDetail || null,
        alignmentApplies: header.alignmentApplies === 'SI', alignmentDetail: header.alignmentDetail || null,
        balancingApplies: header.balancingApplies === 'SI', balancingDetail: header.balancingDetail || null,
        glassReplacementApplies: header.glassReplacementApplies === 'SI', glassReplacementDetail: header.glassReplacementDetail || null,
        electricalWorkApplies: header.electricalWorkApplies === 'SI', electricalDetail: header.electricalDetail || null,
        mechanicalWorkApplies: header.mechanicalWorkApplies === 'SI', mechanicalWorkCode: header.mechanicalWorkCode || null,
        quotedPartsDate: header.quotedPartsDate || null, quotedPartsSupplier: header.quotedPartsSupplier || null, providerId: header.providerId,
      };
      return { ...payload, items: itemsToSave.map((item) => ({ visualOrder: item.visualOrder, affectedPiece: item.affectedPiece, taskCode: item.taskCode, damageLevelCode: item.damageLevelCode, partDecisionCode: item.partDecisionCode, actionCode: item.actionCode, requiresReplacement: item.requiresReplacement, partValue: toDecimal(item.partValue), estimatedHours: toDecimal(item.estimatedHours), laborAmount: toDecimal(item.laborAmount), active: item.active, providerId: item.providerId })) };
  };

  const releaseGenerationAttempt = () => {
    if (generationTimeoutRef.current) window.clearTimeout(generationTimeoutRef.current);
    generationTimeoutRef.current = null;
    generationAttemptRef.current = null;
  };

  const createGenerationAttempt = (payload) => {
    const fingerprint = JSON.stringify(payload);
    const storageKey = budgetGenerationStorageKey(caseId);
    let idempotencyKey = null;
    try {
      const stored = JSON.parse(window.sessionStorage.getItem(storageKey) || 'null');
      if (stored?.fingerprint === fingerprint && typeof stored.idempotencyKey === 'string' && stored.idempotencyKey) idempotencyKey = stored.idempotencyKey;
    } catch {
      // Un storage corrupto no debe impedir que se pueda generar el presupuesto.
    }
    idempotencyKey ||= randomUuid();
    try { window.sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint, idempotencyKey })); } catch { /* El backend mantiene la idempotencia durante esta pantalla. */ }
    return { idempotencyKey, controller: new AbortController(), storageKey, abortMessage: null };
  };

  const cancelGeneration = (message) => {
    const attempt = generationAttemptRef.current;
    if (!attempt || attempt.controller.signal.aborted) return;
    attempt.abortMessage = message;
    attempt.controller.abort();
  };

  const saveMutation = useMutation({
    mutationFn: async ({ closeAfterSave = false, itemsToSave = normalizedItems, payload, generationAttempt }) => {
      const budgetPayload = payload || buildBudgetPayload(itemsToSave, closeAfterSave);
      if (closeAfterSave) {
        const response = generationAttempt
          ? await generateCaseBudget(caseId, budgetPayload, generationAttempt.idempotencyKey, { signal: generationAttempt.controller.signal })
          : await generateCaseBudget(caseId, budgetPayload, randomUuid());
        return response;
      }
      await upsertCaseBudget(caseId, budgetPayload);
        if (['PARTICULAR', 'TODO_RIESGO', 'GRANIZO'].includes(caseDetail?.caseTypeCode)) await syncPartsFromBudget(caseId);
       if (closeAfterSave) await closeCaseBudget(caseId, { reportStatusCode: 'CERRADO', observations: header.observations || null });
    },
    onSuccess: async (response, variables) => { if (variables.generationAttempt) { try { window.sessionStorage.removeItem(variables.generationAttempt.storageKey); } catch { /* No afecta un presupuesto ya generado. */ } } await invalidateWorkspace(); if (variables.closeAfterSave) { await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'budget-comparisons'] }); if (canViewComparison) { setActiveTab('comparison'); setComparisonAnnouncement(`Presupuesto generado. Se importaron ${response?.comparisonSnapshot?.importedPieceCount ?? 0} piezas para comparar.`); window.setTimeout(() => comparisonHeadingRef.current?.focus(), 0); } toast.success('Presupuesto generado y comparación creada.'); } else toast.success('Presupuesto guardado.'); },
    onError: (error, variables) => {
      if (variables.itemsBeforeDelete) setItems(variables.itemsBeforeDelete);
      toast.error(variables.generationAttempt?.abortMessage || (error?.name === 'AbortError' ? 'La acción fue cancelada. Podés intentarlo nuevamente.' : error.message || 'No pude guardar.'));
    },
    onSettled: () => { saveSubmittingRef.current = false; releaseGenerationAttempt(); },
  });
  const workshopPartsMutation = useMutation({ mutationFn: () => syncWorkshopReplacementParts(caseId), onSuccess: async (result) => { await invalidateWorkspace(); toast.success(`Repuestos: ${result.incorporated} incorporados, ${result.updated} actualizados, ${result.alreadyExisted} ya existentes, ${result.unchanged} sin cambios.`); }, onError: (error) => toast.error(error?.name === 'AbortError' ? 'La actualización fue cancelada. Podés intentarlo nuevamente.' : error.message || 'No pude actualizar los repuestos.'), onSettled: () => { workshopPartsSubmittingRef.current = false; } });
  const partsSyncMutation = useMutation({ mutationFn: () => syncPartsFromBudget(caseId), onSuccess: async (result) => { await invalidateWorkspace(); toast.success(`${result.length} repuesto(s) sincronizado(s) desde el presupuesto.`); }, onError: (error) => toast.error(error.message || 'No pude sincronizar los repuestos.'), onSettled: () => { workshopPartsSubmittingRef.current = false; } });
  const particularDecisionMutation = useMutation({
    mutationFn: () => decideParticularBudget(caseId, {
      expectedBudgetVersion: budget.currentVersion,
      decisionCode: decisionForm.decisionCode,
      acceptanceTypeCode: decisionForm.decisionCode === 'ACEPTADO' ? decisionForm.acceptanceTypeCode : null,
      includesVat: decisionForm.decisionCode === 'ACEPTADO' ? decisionForm.includesVat : null,
      agreedAmount: decisionForm.decisionCode === 'ACEPTADO' ? toDecimal(decisionForm.agreedAmount || budget.totalQuoted) : null,
      observation: decisionForm.observation || null,
    }, randomUuid()),
    onSuccess: async () => { await invalidateWorkspace(); toast.success(decisionForm.decisionCode === 'ACEPTADO' ? 'Presupuesto aceptado y pasado a cobro pendiente.' : 'Presupuesto rechazado.'); },
    onError: (error) => toast.error(error.message || 'No pude registrar la decisión del presupuesto.'),
  });

  const guardedSave = (closeAfterSave) => {
    if (saveMutation.isPending || saveSubmittingRef.current) return;
    if (hasIncompleteLines) { toast.error(`${incompleteLines.length} línea(s) incompleta(s).`); return; }
    if (closeAfterSave && pendingReplacementItems.length > 0) {
      toast.error(`Definí Reemplazar o No reemplazar para: ${pendingReplacementItems.map((item) => item.affectedPiece?.trim() || `línea ${item.visualOrder}`).join(', ')}.`);
      return;
    }
    if (closeAfterSave && caseDetail && !caseDetail.principalVehiclePlate?.trim()) { toast.error('Completá la patente en Ficha Técnica.'); return; }
    saveSubmittingRef.current = true;
    if (closeAfterSave && isThirdPartyWorkshop) {
      const payload = buildBudgetPayload(normalizedItems, true);
      const generationAttempt = createGenerationAttempt(payload);
      generationAttemptRef.current = generationAttempt;
      generationTimeoutRef.current = window.setTimeout(() => cancelGeneration('La generación tardó demasiado y se canceló la espera. Podés reintentar: se recuperará sin duplicar el presupuesto.'), BUDGET_GENERATION_TIMEOUT_MS);
      saveMutation.mutate({ closeAfterSave, payload, generationAttempt });
      return;
    }
    saveMutation.mutate({ closeAfterSave });
  };

  const guardedWorkshopPartsSync = () => {
    if (workshopPartsMutation.isPending || partsSyncMutation.isPending || workshopPartsSubmittingRef.current) return;
    workshopPartsSubmittingRef.current = true;
    if (isThirdPartyWorkshop) workshopPartsMutation.mutate();
    else partsSyncMutation.mutate();
  };

  const removeItem = (visualOrder) => {
    const nextItems = items.filter((item) => item.visualOrder !== visualOrder);
    setItems(nextItems);
    saveMutation.mutate({ itemsToSave: nextItems, itemsBeforeDelete: items });
  };

  // Documents
  const photoInputRef = useRef(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const docsQuery = useQuery({
    queryKey: ['cases', caseId, 'documents', 'PRESUPUESTO'],
    queryFn: async () => {
      const rels = (await requestJson(`/cases/${caseId}/documents?moduleCode=PRESUPUESTO`)).filter((relation) => relation.moduleCode === 'PRESUPUESTO');
      const stored = JSON.parse(window.localStorage.getItem('front2.session.v1') || '{}');
      const docs = await Promise.all(rels.map(async (rel) => {
        try {
          const doc = await requestJson(`/documents/${rel.documentId}`);
          let blobUrl = null;
          if (doc.mimeType?.startsWith('image/') || doc.mimeType?.startsWith('video/')) {
            const resp = await fetch(`/api/v1/cases/${caseId}/documents/${doc.id}/download`, { headers: { Authorization: `Bearer ${stored.accessToken}` } });
            if (resp.ok) { const blob = await resp.blob(); blobUrl = URL.createObjectURL(blob); }
          }
          return withBudgetDocumentRelation(doc, rel, blobUrl);
        } catch { return null; }
      }));
      return docs.filter(Boolean);
    },
  });
  const uploadBudgetFile = useCallback(async (file) => {
      const catalogs = await requestJson('/documents/catalogs');
      const categoryId = catalogs.categories?.find((category) => category.code === 'OTRO')?.id;
      if (!categoryId) throw new Error('No está disponible la categoría documental Otro.');
      return uploadFileResumably({
        file,
        metadata: { caseId, categoryId, originCode: 'TALLER', observations: file.name },
        relation: { caseId: Number(caseId), entityType: 'CASO', entityId: Number(caseId), moduleCode: 'PRESUPUESTO', principal: false, visibleToCustomer: false, visualOrder: 0 },
      });
  }, [caseId]);
  const budgetFileUpload = useBatchFileUpload({
    uploadFile: uploadBudgetFile,
    onCompleted: async ({ uploaded }) => {
      if (!uploaded.length) return;
      await queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'documents'] });
      toast.success(`${uploaded.length} archivo(s) subido(s).`);
    },
  });
  const deleteDocMutation = useMutation({
    mutationFn: (relationId) => requestJson(`/document-relations/${requireRelationId(relationId)}`, { method: 'DELETE' }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'documents'] }); toast.success('Documento desvinculado del presupuesto.'); },
    onError: (error) => toast.error(error.message),
  });

  return (
      <div className="mt-5 space-y-5">
      {/* Barra superior */}
       <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card px-4 py-2 text-sm font-medium">{workshopInfo?.branchName || 'Taller Zapata'}</div>
        {budget?.reportStatusCode === 'CERRADO' ? (
            <Button className="bg-emerald-600 hover:bg-emerald-700" size="sm" onClick={async () => { const stored = JSON.parse(window.localStorage.getItem('front2.session.v1') || '{}'); const r = await fetch(`/api/v1/cases/${caseId}/budget/pdf`, { headers: { Authorization: `Bearer ${stored.accessToken}` } }); if (!r.ok) return toast.error('No se pudo descargar.'); const b = await r.blob(); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `presupuesto-${caseId}.pdf`; a.click(); URL.revokeObjectURL(u); }}><FileDown className="mr-1.5 h-4 w-4" />Descargar PDF</Button>
        ) : null}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={guardedWorkshopPartsSync} disabled={workshopPartsMutation.isPending || partsSyncMutation.isPending}>{workshopPartsMutation.isPending || partsSyncMutation.isPending ? 'Actualizando repuestos...' : isThirdPartyWorkshop ? 'Forzar actualización de repuestos' : 'Sincronizar repuestos'}</Button>
          <Button variant="outline" onClick={() => guardedSave(false)} disabled={saveMutation.isPending}><Save className="mr-1.5 h-4 w-4" />{saveMutation.isPending ? 'Guardando...' : 'Guardar cambios'}</Button>
          <Button onClick={() => guardedSave(true)} disabled={saveMutation.isPending}><ShieldCheck className="mr-1.5 h-4 w-4" />{saveMutation.isPending ? 'Generando presupuesto...' : 'Generar presupuesto'}</Button>
          {saveMutation.isPending && generationAttemptRef.current ? <Button variant="outline" onClick={() => cancelGeneration('Se canceló la espera. Podés reintentar: se recuperará sin duplicar el presupuesto.')}>Cancelar espera</Button> : null}
        </div>
       </div>

       {isParticular && budget?.reportStatusCode === 'CERRADO' ? <ParticularBudgetDecisionCard budget={budget} form={decisionForm} onChange={setDecisionForm} onSubmit={() => particularDecisionMutation.mutate()} submitting={particularDecisionMutation.isPending} /> : null}

       <div role="tablist" aria-label="Presupuesto" className="flex w-fit rounded-xl border border-border/60 bg-muted/40 p-1">
        {tabIds.map((id) => <button key={id} id={`budget-tab-${id}`} role="tab" aria-selected={activeTab === id} aria-controls={`budget-panel-${id}`} tabIndex={activeTab === id ? 0 : -1} className={`min-h-11 rounded-lg px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeTab === id ? 'bg-card shadow-sm' : 'text-muted-foreground'}`} onClick={() => setActiveTab(id)} onKeyDown={(event) => { const current = tabIds.indexOf(activeTab); let next = current; if (event.key === 'ArrowRight') next = (current + 1) % tabIds.length; if (event.key === 'ArrowLeft') next = (current + tabIds.length - 1) % tabIds.length; if (event.key === 'Home') next = 0; if (event.key === 'End') next = tabIds.length - 1; if (next !== current) { event.preventDefault(); moveTab(tabIds[next]); } }}>{id === 'content' ? 'Contenido actual' : 'Comparación'}</button>)}
      </div>
      <p className="sr-only" aria-live="polite">{comparisonAnnouncement}</p>

      <div id="budget-panel-content" role="tabpanel" aria-labelledby="budget-tab-content" hidden={activeTab !== 'content'}>
       {hasIncompleteLines ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          ⚠️ {incompleteLines.length} línea(s) sin pieza, acción o daño.
        </div>
       ) : null}
       {pendingReplacementItems.length > 0 ? (
         <div role="alert" className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
           ⚠️ Antes de generar el presupuesto, definí <strong>Reemplazar</strong> o <strong>No reemplazar</strong> para: {pendingReplacementItems.map((item) => item.affectedPiece?.trim() || `línea ${item.visualOrder}`).join(', ')}.
         </div>
       ) : null}

      {/* Membrete */}
      <div className="rounded-2xl border border-border/60 bg-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3">
          <div><h3 className="text-lg font-bold tracking-tight">{workshopInfo?.razonSocial || workshopInfo?.organizationName || 'Taller Zapata'}</h3><p className="text-xs text-muted-foreground">Mecánica, chapería & pintura</p></div>
          <span className="text-sm font-medium">{caseDetail?.folderCode} — {caseDetail?.principalCustomerName}</span>
        </div>
        <div className="grid gap-x-4 gap-y-2 text-sm md:grid-cols-2 xl:grid-cols-5">
          <span><span className="text-muted-foreground">CUIT:</span> {workshopInfo?.cuit || '—'}</span>
          <span><span className="text-muted-foreground">IVA:</span> {workshopInfo?.condicionIva || '—'}</span>
          <span><span className="text-muted-foreground">Dirección:</span> {workshopInfo?.addressLine1 || '—'}{workshopInfo?.city ? `, ${workshopInfo.city}` : ''}</span>
          <span><span className="text-muted-foreground">Tel:</span> {workshopInfo?.phone || '—'}</span>
          <span><span className="text-muted-foreground">Wsp:</span> {workshopInfo?.whatsapp || '—'}</span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="space-y-1"><Label className="text-xs">Fecha presupuesto</Label><Input type="date" value={header.budgetDate} onChange={(e) => setHeader((c) => ({ ...c, budgetDate: e.target.value }))} /></div>
          <div className="space-y-1"><Label className="text-xs">Autorizó</Label><Input value={header.authorizedByName} onChange={(e) => setHeader((c) => ({ ...c, authorizedByName: e.target.value }))} /></div>
          <div className="space-y-1"><Label className="text-xs">Interesado</Label><Input value={header.interestedName} onChange={(e) => setHeader((c) => ({ ...c, interestedName: e.target.value }))} /></div>
        </div>
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="min-w-[260px] px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Pieza afectada</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Tarea</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Acción a ejecutar</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Nivel de daño</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Decisión</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Proveedor</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">$ Repuestos</th>
                <th className="w-10 px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {normalizedItems.map((item, index) => (
                <tr key={`${item.id || 'new'}-${index}`} className="border-t border-border/40 hover:bg-accent/20">
                  <td className="min-w-[260px] px-4 py-2"><Input className="h-10 rounded-xl text-sm" value={item.affectedPiece} onChange={(e) => updateItem(setItems, index, 'affectedPiece', e.target.value)} placeholder="Ej: Guardabarros delantero derecho" /></td>
                  <td className="px-4 py-2"><select aria-label={`Tarea para ${item.affectedPiece || `línea ${index + 1}`}`} className="h-10 w-full min-w-[130px] rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary" value={item.taskCode} onChange={(e) => updateItem(setItems, index, 'taskCode', e.target.value)}><option value="">Seleccionar…</option>{taskOptions.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}</select></td>
                  <td className="px-4 py-2"><select aria-label={`Acción para ${item.affectedPiece || `línea ${index + 1}`}`} className="h-10 w-full min-w-[130px] rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary" value={item.actionCode} onChange={(e) => e.target.value === '__ADD_ACTION_TYPE__' ? openActionCreation(index) : updateItem(setItems, index, 'actionCode', e.target.value)}><option value="">Seleccionar…</option>{actionOptions.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}{canManageActionCatalog ? <option value="__ADD_ACTION_TYPE__">Agregar tipo de acción</option> : null}</select></td>
                  <td className="px-4 py-2"><select aria-label={`Nivel de daño para ${item.affectedPiece || `línea ${index + 1}`}`} className="h-10 w-full min-w-[130px] rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary" value={item.damageLevelCode} onChange={(e) => updateItem(setItems, index, 'damageLevelCode', e.target.value)}><option value="">Seleccionar…</option>{damageOptions.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</select></td>
                  <td className="px-4 py-2"><select aria-label={`Decisión para ${item.affectedPiece || `línea ${index + 1}`}`} className="h-10 w-full min-w-[110px] rounded-xl border border-input bg-background px-3 text-sm outline-none focus:border-primary" value={item.partDecisionCode} onChange={(e) => updateItem(setItems, index, 'partDecisionCode', e.target.value)}><option value="">Definí una decisión</option>{decisionOptions.map((o) => <option key={o.code} value={o.code} disabled={o.code === 'A_VERIFICAR'}>{replacementDecisionLabel(o)}</option>)}</select></td>
                  <td className="min-w-[220px] px-4 py-2"><ProviderSelector value={item.providerSnapshot || ''} providerId={item.providerId} canSearch={canViewProviders} allowManual={false} ariaLabel={`Proveedor para ${item.affectedPiece || `línea ${index + 1}`}`} onChange={({ providerId, snapshot }) => setItems((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, providerId, providerSnapshot: snapshot } : entry))} /></td>
                  <td className="px-4 py-2"><Input className="h-10 w-28 rounded-xl text-right text-sm" type="number" min="0" step="0.01" value={item.partValue} onChange={(e) => updateItem(setItems, index, 'partValue', e.target.value)} /></td>
                  <td className="px-2 py-2"><Button type="button" aria-label={`Eliminar tarea ${index + 1}`} variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive" onClick={() => removeItem(item.visualOrder)} disabled={saveMutation.isPending}><X className="h-3.5 w-3.5" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-border/40 px-4 py-3">
          <Button variant="ghost" size="sm" disabled={lastLineIncomplete} onClick={() => setItems((c) => [...c, createEmptyItem(Math.max(0, ...c.map((item) => item.visualOrder)) + 1)])}><Plus className="mr-1.5 h-4 w-4" />+ Agregar tarea</Button>
          {lastLineIncomplete ? <span className="ml-3 text-xs text-amber-600">Completá la línea actual antes de agregar otra.</span> : null}
        </div>
       </div>

       {/* Trabajos adicionales */}
      <div className="rounded-2xl border border-border/60 bg-card p-5">
        <h4 className="mb-3 text-sm font-semibold">Trabajos adicionales</h4>
        <div className="flex flex-col gap-3">
          {[
            ['Estiraje en bancada', 'benchStraighteningApplies', 'benchStraighteningDetail'],
            ['Alineación', 'alignmentApplies', 'alignmentDetail'],
            ['Balanceo', 'balancingApplies', 'balancingDetail'],
            ['Recambio cristales', 'glassReplacementApplies', 'glassReplacementDetail'],
            ['Trabajos sist. eléctrico', 'electricalWorkApplies', 'electricalDetail'],
            ['Trabajos de mecánica', 'mechanicalWorkApplies', 'mechanicalWorkCode'],
          ].map(([label, appliesKey, detailKey]) => (
            <div key={label} className="flex flex-wrap items-center gap-2">
              <span className="min-w-[160px] text-xs font-medium text-muted-foreground">{label}</span>
              <select className="h-10 w-20 rounded-xl border border-input bg-background px-2 text-sm outline-none focus:border-primary" value={header[appliesKey] || 'NO'} onChange={(e) => setHeader((c) => ({ ...c, [appliesKey]: e.target.value }))}>
                {yesNoAV.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
              <Input className="h-10 flex-1 min-w-[200px] rounded-xl text-sm" value={header[detailKey] || ''} onChange={(e) => setHeader((c) => ({ ...c, [detailKey]: e.target.value }))} placeholder="Detalle" maxLength={detailKey === 'mechanicalWorkCode' ? 255 : undefined} />
            </div>
          ))}
        </div>
      </div>

      {/* Repuestos cotizados + Observaciones */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-border/60 bg-card p-5">
          <h4 className="mb-3 text-sm font-semibold">Repuestos cotizados</h4>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1"><Label className="text-xs">Fecha</Label><Input type="date" className="h-10 rounded-xl text-sm" value={header.quotedPartsDate} onChange={(e) => setHeader((c) => ({ ...c, quotedPartsDate: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Proveedor</Label><ProviderSelector value={header.quotedPartsSupplier} providerId={header.providerId} onChange={({ providerId, snapshot }) => setHeader((current) => ({ ...current, providerId, quotedPartsSupplier: snapshot || '' }))} /></div>
          </div>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card p-5">
          <h4 className="mb-3 text-sm font-semibold">Observaciones</h4>
          <Textarea rows={3} value={header.observations} onChange={(e) => setHeader((c) => ({ ...c, observations: e.target.value }))} />
        </div>
      </div>

      {/* Totales */}
      <div className="rounded-2xl border border-border/60 bg-card p-5">
        <h4 className="mb-3 text-sm font-semibold">Totales y estimaciones</h4>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1"><Label className="text-xs">Días estimados</Label><Input className="h-10 rounded-xl text-sm" type="number" min="0" value={header.estimatedDays} onChange={(e) => setHeader((c) => ({ ...c, estimatedDays: e.target.value }))} /></div>
          <div className="space-y-1"><Label className="text-xs">MO sin IVA</Label><Input className="h-10 rounded-xl text-sm" type="number" min="0" step="0.01" value={header.laborWithoutVat} onChange={(e) => setHeader((c) => ({ ...c, laborWithoutVat: e.target.value }))} /></div>
          <div className="space-y-1"><Label className="text-xs">Mínimo cierre MO</Label><Input className="h-10 rounded-xl text-sm" type="number" min="0" step="0.01" value={header.minimumCloseAmount} onChange={(e) => setHeader((c) => ({ ...c, minimumCloseAmount: e.target.value }))} /></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-border/50 bg-background/70 px-4 py-3 text-sm">
          <span><span className="text-muted-foreground">Total repuestos: </span><span className="font-semibold">{fmt(partsSum)}</span></span>
          <span><span className="text-muted-foreground">MO s/IVA: </span><span className="font-semibold">{fmt(laborWithoutVat)}</span></span>
          <span><span className="text-muted-foreground">MO IVA incl.: </span><span className="font-semibold">{fmt(laborWithVat)}</span></span>
          <span><span className="text-muted-foreground">Total MO + Repuestos: </span><span className="font-bold text-primary">{fmt(laborWithVat + partsSum)}</span></span>
        </div>
      </div>

      {/* Fotos */}
      <div className="rounded-2xl border border-border/60 bg-card p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-semibold">Archivos del presupuesto</p>
          <Button variant="outline" size="sm" onClick={() => photoInputRef.current?.click()} disabled={!canUploadBudgetDocuments || budgetFileUpload.isUploading} title={!canUploadBudgetDocuments ? 'Requiere permisos para subir y relacionar documentos.' : undefined}><ImagePlus className="mr-1.5 h-4 w-4" />{budgetFileUpload.isUploading ? 'Subiendo fotos…' : 'Agregar archivos'}</Button>
        </div>
        <input ref={photoInputRef} type="file" multiple className="hidden" onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) budgetFileUpload.upload(files); e.target.value = ''; }} />
        <BatchFileUploadStatus upload={budgetFileUpload} noun="fotos" />
        {(docsQuery.data ?? []).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">Todavía no hay archivos.</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {(docsQuery.data ?? []).map((doc) => (
              <button key={doc.id} type="button" className="group relative block h-32 w-32 overflow-hidden rounded-2xl border border-border/60 bg-muted" onClick={() => setPreviewDoc(doc)}>
                {doc.mimeType?.startsWith('image/') ? (<><img src={doc.blobUrl || ''} alt={doc.fileName} className="h-full w-full object-cover" /><div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100"><Eye className="h-6 w-6 text-white drop-shadow" /></div></>) : doc.mimeType?.startsWith('video/') ? (<div className="flex h-full w-full items-center justify-center bg-black/20"><Eye className="h-6 w-6 text-white drop-shadow" /><span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[9px] text-white">VIDEO</span></div>) : (<div className="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground"><Eye className="h-4 w-4" />{doc.extension?.toUpperCase()}</div>)}
                <button type="button" aria-label={`Desvincular ${doc.fileName}`} className="absolute right-1 top-1 rounded-lg bg-black/50 p-1 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); setDeleteConfirm(doc); }}><Trash2 className="h-3 w-3" /></button>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Preview modal */}
      {previewDoc ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85" onClick={() => setPreviewDoc(null)}>
          <button type="button" className="absolute right-6 top-6 rounded-2xl bg-white/10 p-3 text-white transition hover:bg-white/20" onClick={() => setPreviewDoc(null)}><X className="h-6 w-6" /></button>
          <div className="flex h-full w-full items-center justify-center p-8" onClick={(e) => e.stopPropagation()}>
            {previewDoc.mimeType?.startsWith('image/') && previewDoc.blobUrl ? (<img src={previewDoc.blobUrl} alt={previewDoc.fileName} className="max-h-full max-w-full rounded-3xl object-contain shadow-haze" />) : previewDoc.mimeType?.startsWith('video/') ? (<video controls autoPlay className="max-h-full max-w-full rounded-3xl shadow-haze"><source src={previewDoc.blobUrl || ''} type={previewDoc.mimeType} /></video>) : (<div className="flex flex-col items-center gap-3 rounded-3xl bg-card p-10 text-muted-foreground"><Eye className="h-10 w-10" /><p className="text-sm">{previewDoc.fileName}</p></div>)}
          </div>
        </div>
      ) : null}
      </div>
      {canViewComparison ? <div id="budget-panel-comparison" role="tabpanel" aria-labelledby="budget-tab-comparison" hidden={activeTab !== 'comparison'} className="mt-5">
        {activeTab === 'comparison' ? <BudgetComparisonPanel caseId={caseId} focusRef={comparisonHeadingRef} canViewProviders={session?.authorities?.includes('proveedor.ver')} canManageProviders={session?.authorities?.includes('proveedor.gestionar')} onGenerate={() => guardedSave(true)} /> : null}
      </div> : null}

      {/* Delete confirm */}
      {deleteConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setDeleteConfirm(null)}>
          <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-haze" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold">¿Quitar documento del presupuesto?</h3><p className="mt-2 text-sm text-muted-foreground">Se desvinculará <strong>{deleteConfirm.fileName}</strong> de este presupuesto.</p>
            <div className="mt-5 flex gap-3"><Button variant="outline" className="flex-1" onClick={() => setDeleteConfirm(null)}>Cancelar</Button><Button variant="destructive" className="flex-1" onClick={() => { deleteDocMutation.mutate(deleteConfirm.relationId); setDeleteConfirm(null); }}><Trash2 className="mr-1.5 h-4 w-4" />Desvincular</Button></div>
          </div>
        </div>
      ) : null}
      <Dialog open={actionItemIndex != null} onClose={() => { if (!createActionTypeMutation.isPending) setActionItemIndex(null); }} title="Agregar tipo de acción" description="Quedará disponible en futuros presupuestos.">
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!newActionName.trim()) { setActionCreationError('Ingresá un nombre para el tipo de acción.'); return; } setActionCreationError(''); createActionTypeMutation.mutate(); }}>
          <div><Label htmlFor="budget-action-type-name">Nombre</Label><Input id="budget-action-type-name" data-dialog-initial-focus value={newActionName} onChange={(event) => setNewActionName(event.target.value)} maxLength={120} required /></div>
          {actionCreationError ? <p role="alert" className="text-sm text-destructive">{actionCreationError}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setActionItemIndex(null)} disabled={createActionTypeMutation.isPending}>Cancelar</Button><Button type="submit" disabled={createActionTypeMutation.isPending}>{createActionTypeMutation.isPending ? 'Guardando...' : 'Guardar tipo de acción'}</Button></div>
        </form>
      </Dialog>
    </div>
  );
};

const updateItem = (setItems, index, key, value) => { setItems((c) => c.map((item, ci) => ci === index ? { ...item, [key]: value } : item)); };

const ParticularBudgetDecisionCard = ({ budget, form, onChange, onSubmit, submitting }) => {
  const decision = budget.particularDecision;
  const totalQuoted = toDecimal(budget.totalQuoted);
  if (decision) return <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5" aria-label="Decisión del presupuesto particular">
    <h3 className="text-base font-semibold">{decision.decisionCode === 'ACEPTADO' ? 'Presupuesto aceptado · Pendiente de cobro' : 'Presupuesto rechazado'}</h3>
    {decision.decisionCode === 'ACEPTADO' ? <p className="mt-2 text-sm">Importe acordado: <strong>{fmt(decision.agreedAmount)}</strong> · {decision.acceptanceTypeCode === 'PARCIAL' ? 'Aceptación parcial' : 'Aceptación total'}{decision.includesVat ? ' · Incluye IVA' : ' · Sin IVA'}.</p> : null}
    {decision.observation ? <p className="mt-2 text-sm text-muted-foreground">Observación: {decision.observation}</p> : null}
    {decision.decisionCode === 'ACEPTADO' ? <p className="mt-3 text-sm text-muted-foreground">El cobro sigue pendiente: se registra un movimiento financiero recién cuando el cliente paga efectivamente.</p> : null}
  </section>;
  return <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5" aria-label="Aceptar o rechazar presupuesto particular">
    <h3 className="text-base font-semibold">Decisión del cliente</h3><p className="mt-1 text-sm text-muted-foreground">La aceptación crea una única obligación pendiente de cobro; no registra un pago.</p>
    <div className="mt-4 flex flex-wrap gap-2"><Button type="button" variant={form.decisionCode === 'ACEPTADO' ? 'default' : 'outline'} onClick={() => onChange((current) => ({ ...current, decisionCode: 'ACEPTADO' }))}>Aceptar y pasar a Pagos</Button><Button type="button" variant={form.decisionCode === 'RECHAZADO' ? 'destructive' : 'outline'} onClick={() => onChange((current) => ({ ...current, decisionCode: 'RECHAZADO' }))}>Rechazar</Button></div>
    {form.decisionCode === 'ACEPTADO' ? <div className="mt-4 grid gap-3 md:grid-cols-3"><label className="text-sm">Alcance<select className="mt-1 h-10 w-full rounded-xl border bg-background px-3" value={form.acceptanceTypeCode} onChange={(event) => onChange((current) => ({ ...current, acceptanceTypeCode: event.target.value, agreedAmount: event.target.value === 'TOTAL' ? String(totalQuoted) : current.agreedAmount }))}><option value="TOTAL">Total</option><option value="PARCIAL">Parcial</option></select></label><label className="text-sm">Importe acordado<Input className="mt-1" type="number" min="0.01" max={totalQuoted} step="0.01" value={form.acceptanceTypeCode === 'TOTAL' ? totalQuoted : form.agreedAmount} disabled={form.acceptanceTypeCode === 'TOTAL'} onChange={(event) => onChange((current) => ({ ...current, agreedAmount: event.target.value }))} /></label><label className="text-sm">IVA<select className="mt-1 h-10 w-full rounded-xl border bg-background px-3" value={form.includesVat ? 'SI' : 'NO'} onChange={(event) => onChange((current) => ({ ...current, includesVat: event.target.value === 'SI' }))}><option value="SI">Incluido</option><option value="NO">No incluido</option></select></label></div> : null}
    <label className="mt-4 block text-sm">{form.decisionCode === 'RECHAZADO' ? 'Motivo de rechazo' : form.acceptanceTypeCode === 'PARCIAL' ? 'Observación de la aceptación parcial' : 'Observación (opcional)'}<Textarea className="mt-1" value={form.observation} onChange={(event) => onChange((current) => ({ ...current, observation: event.target.value }))} /></label>
    <div className="mt-4 flex justify-end"><Button type="button" onClick={onSubmit} disabled={submitting}>{submitting ? 'Guardando…' : form.decisionCode === 'ACEPTADO' ? 'Confirmar y pasar a Pagos' : 'Confirmar rechazo'}</Button></div>
  </section>;
};
