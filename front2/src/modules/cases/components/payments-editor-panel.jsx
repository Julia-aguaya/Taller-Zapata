import { cloneElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Building2, CheckCircle, FileDown, Receipt, Save } from 'lucide-react';
import { toast } from 'sonner';
import { createFinancialMovement, createReceipt, getClientPaymentPdfUrl, getFinanceCatalogs, getReceiptPdfUrl, getThirdPartyWorkshopCompanyPaymentSummary, getThirdPartyWorkshopRetentions, listFinancialMovements, listReceipts, saveThirdPartyWorkshopRetentions, selectParticularComprobanteIntent } from '@/modules/cases/api/finance-api';
import { annulCleasCompanyPayment, annulCleasCustomerFranchisePayment, downloadCleasLiquidationPdf, getCleasCompanyPaymentSummary, getCleasFinancialPlan, getCleasFranchisePaymentSummary, registerCleasCompanyFranchisePayment, registerCleasCompanyPayment, registerCleasCustomerFranchisePayment, saveCleasFinancialPlan } from '@/modules/cases/api/cleas-api';
import { extraBudgetQueryKey, registerExtraBudgetPayment } from '@/modules/cases/api/extra-budget-api';
import { requestJson } from '@/shared/api/http-client';
import { uploadFileResumably } from '@/modules/cases/api/resumable-file-upload-api';
import { readStoredAuth } from '@/shared/auth/session-storage';
import { useSession } from '@/modules/auth/providers/session-provider';
import { hasGlobalAdminScope } from '@/modules/auth/lib/global-admin-scope';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { Dialog } from '@/shared/ui/dialog';
import { Card } from '@/shared/ui/card';
import { deriveUnfavorableFranchiseSettlement } from '@/modules/cases/components/cleas/cleas-franchise-settlement';
import { getLegalCase, getLegalRecoverables, getThirdParty } from '@/modules/cases/api/third-party-api';

const toAmount = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatCurrency = (amount) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(amount || 0);

const fiscalReceiptDisplayNumber = (salePoint, fiscalNumber) => `${salePoint}-${fiscalNumber}`;

const COMPROBANTE_TYPES = [
  { value: 'A', label: 'A — Factura con IVA' },
  { value: 'C', label: 'C — Factura sin IVA (Consumidor Final / Monotributo)' },
  { value: 'R', label: 'R — Recibo sin IVA' },
];

const CANCELACION_TYPES = [
  { value: 'TOTAL', label: 'Total' },
  { value: 'PARCIAL', label: 'Parcial' },
  { value: 'BONIFICACION', label: 'Bonificación' },
];

const PAYMENT_METHODS = [
  { value: 'TRANSFERENCIA', label: 'Transferencia' },
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'TARJETA', label: 'Tarjeta de crédito' },
  { value: 'OTRO', label: 'Otro' },
];

const COMPANY_RETENTIONS = [
  { retentionTypeCode: 'IVA', label: 'IVA' },
  { retentionTypeCode: 'GANANCIAS', label: 'Ganancias' },
  { retentionTypeCode: 'CONTRIB_PATRIMONIAL', label: 'Contr. Patr.' },
  { retentionTypeCode: 'IIBB', label: 'IIBB' },
  { retentionTypeCode: 'DREI', label: 'DREI' },
  { retentionTypeCode: 'OTRA', label: 'Otra' },
];

const newCompanyPayment = () => ({
  amount: '',
  movementAt: new Date().toISOString().slice(0, 16),
  paymentMethodCode: 'TRANSFERENCIA',
  retentions: COMPANY_RETENTIONS.map(({ retentionTypeCode }) => ({ retentionTypeCode, amount: '', detail: '' })),
});

export const PaymentsEditorPanel = ({ caseId, caseDetail, budget, particularFinanceSummary, clientPaymentRequest, onClientPaymentRequestHandled, nroCleas, cleasAgreedAmount, cleasFranchiseDistribution, cleasOver, cleasOpinion, cleasClosedAt, cleasWorkflowGuard, onSaved }) => {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const authorities = session?.authorities;
  const canCreatePayments = !authorities || authorities.includes('finanza.pago.crear');
  const canCreateReceipts = !authorities || authorities.includes('finanza.recibo.crear');
  const hasExceptionalFinancePermission = authorities?.includes('finanza.excepcional.modificar') ?? false;
  const canHandleExceptionalFinance = hasExceptionalFinancePermission && hasGlobalAdminScope(session);
  const lacksGlobalExceptionalFinanceScope = hasExceptionalFinancePermission && !hasGlobalAdminScope(session);

  const [comprobanteTipo, setComprobanteTipo] = useState(particularFinanceSummary?.comprobanteIntentCode || 'A');
  const [form, setForm] = useState({
    amount: '',
    movementAt: new Date().toISOString().slice(0, 16),
    advancePayment: 'NO',
    cancelacionTipo: 'TOTAL',
    bonificacionMonto: '',
    bonificacionFecha: new Date().toISOString().slice(0, 10),
    bonificacionMotivo: '',
    paymentMethodCode: 'EFECTIVO',
    paymentMethodDetail: '',
    factura: 'NO',
    razonSocial: '',
    facturaNumero: '',
    externalReference: '',
    reason: '',
  });
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [localClientPaymentRequest, setLocalClientPaymentRequest] = useState(null);
  const [cancelMovement, setCancelMovement] = useState(null);
  const [franchiseCompanyPayment, setFranchiseCompanyPayment] = useState({ statusCode: 'COBRADO', paymentDate: new Date().toISOString().slice(0, 10), documentId: '', proofFile: null });
  const companyPaymentSubmittingRef = useRef(false);
  const clientPaymentSubmittingRef = useRef(false);

  useEffect(() => {
    if (particularFinanceSummary?.comprobanteIntentCode) setComprobanteTipo(particularFinanceSummary.comprobanteIntentCode);
  }, [particularFinanceSummary?.comprobanteIntentCode]);

  const movementsQuery = useQuery({ queryKey: ['cases', String(caseId), 'financial-movements'], queryFn: () => listFinancialMovements(caseId) });
  const receiptsQuery = useQuery({ queryKey: ['cases', String(caseId), 'receipts'], queryFn: () => listReceipts(caseId) });
  const insuranceProcessingQuery = useQuery({ queryKey: ['cases', String(caseId), 'insurance-processing'], queryFn: () => requestJson(`/cases/${caseId}/insurance-processing`), enabled: caseDetail?.caseTypeCode === 'TODO_RIESGO' || caseDetail?.caseTypeCode === 'GRANIZO' });
  const caseInsuranceQuery = useQuery({ queryKey: ['cases', String(caseId), 'insurance'], queryFn: () => requestJson(`/cases/${caseId}/insurance`), enabled: ['TODO_RIESGO', 'GRANIZO', 'RECLAMO_TERCEROS_ABOGADO'].includes(caseDetail?.caseTypeCode) });
  const thirdPartyQuery = useQuery({ queryKey: ['cases', String(caseId), 'third-party'], queryFn: () => getThirdParty(caseId), enabled: ['RECLAMO_TERCEROS', 'RECLAMO_TERCEROS_ABOGADO'].includes(caseDetail?.caseTypeCode) });
  const legalCaseQuery = useQuery({ queryKey: ['cases', String(caseId), 'legal'], queryFn: () => getLegalCase(caseId), enabled: caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS_ABOGADO' });
  const legalRecoverablesQuery = useQuery({ queryKey: ['cases', String(caseId), 'legal-recoverables'], queryFn: () => getLegalRecoverables(caseId), enabled: caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS_ABOGADO' && Boolean(legalCaseQuery.data) });
  const franchiseQuery = useQuery({ queryKey: ['cases', String(caseId), 'franchise'], queryFn: () => requestJson(`/cases/${caseId}/franchise`), enabled: caseDetail?.caseTypeCode === 'TODO_RIESGO' });
  const paymentBreakdownQuery = useQuery({ queryKey: ['cases', String(caseId), 'finance', 'payment-breakdown'], queryFn: () => requestJson(`/cases/${caseId}/finance/payment-breakdown`), enabled: caseDetail?.caseTypeCode !== 'GRANIZO' });
  const cleasDefinitionQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'definition'], queryFn: () => requestJson(`/cases/${caseId}/cleas/definition`), enabled: caseDetail?.caseTypeCode === 'CLEAS' });
  const processing = insuranceProcessingQuery.data;

  const isInsurance = ['TODO_RIESGO', 'GRANIZO'].includes(caseDetail?.caseTypeCode);
  const isParticular = caseDetail?.caseTypeCode === 'PARTICULAR';
  const isTodoRiesgo = caseDetail?.caseTypeCode === 'TODO_RIESGO';
  const isGranizo = caseDetail?.caseTypeCode === 'GRANIZO';
  const isCleas = caseDetail?.caseTypeCode === 'CLEAS';
  const isThirdPartyWorkshop = caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS';
  const isThirdPartyLawyer = caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS_ABOGADO';
  const isCompanyManaged = isInsurance || isThirdPartyWorkshop;
  const cleasScope = cleasDefinitionQuery.data?.scopeCode === 'FRANQUICIA' ? 'franchise' : cleasDefinitionQuery.data?.scopeCode === 'DANIO_TOTAL' ? 'damage' : cleasOver;
  const cleasDirection = cleasDefinitionQuery.data?.opinionCode === 'EN_CONTRA' ? 'unfavorable' : cleasDefinitionQuery.data?.opinionCode === 'A_FAVOR' ? 'favorable' : cleasOpinion;
  const isCleasAdverseTotal = isCleas && cleasScope === 'damage' && cleasDirection === 'unfavorable';
  const isClosedCleas = isCleasAdverseTotal && Boolean(cleasClosedAt);
  const blockCleasPayments = Boolean(cleasWorkflowGuard) || isClosedCleas;
  const isUnfavorableFranchise = isCleas && cleasScope === 'franchise' && cleasDirection === 'unfavorable';
  const isFavorableFranchise = isCleas && cleasScope === 'franchise' && cleasDirection === 'favorable';
  const franchiseSummaryQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'franchise-summary'], queryFn: () => getCleasFranchisePaymentSummary(caseId), enabled: isUnfavorableFranchise });
  const cleasDocumentsQuery = useQuery({ queryKey: ['cases', String(caseId), 'documents'], queryFn: () => requestJson(`/cases/${caseId}/documents`), enabled: isCleas });
  const documentCategoriesQuery = useQuery({ queryKey: ['documents', 'catalogs'], queryFn: () => requestJson('/documents/catalogs'), enabled: isCleas });
  const customerCompanyPaymentProofCategory = (documentCategoriesQuery.data?.categories ?? []).find((category) => category.code === 'COMPROBANTE_PAGO_CLIENTE_COMPANIA_CLEAS');
  const customerCompanyPaymentProofs = (cleasDocumentsQuery.data ?? []).filter((document) => String(document.categoryId) === String(customerCompanyPaymentProofCategory?.id));
  const franchiseCompanyPaymentMutation = useMutation({
    mutationFn: async () => {
      let documentId = franchiseCompanyPayment.documentId ? Number(franchiseCompanyPayment.documentId) : null;
      if (franchiseCompanyPayment.proofFile) {
        const category = (documentCategoriesQuery.data?.categories ?? []).find((item) => item.code === 'COMPROBANTE_PAGO_CLIENTE_COMPANIA_CLEAS');
        if (!category) throw new Error('No está disponible la categoría de comprobante cliente → compañía CLEAS.');
        const document = await uploadFileResumably({ file: franchiseCompanyPayment.proofFile, metadata: { caseId, categoryId: category.id, originCode: 'CLEAS', observations: franchiseCompanyPayment.proofFile.name } });
        documentId = document.id;
      }
      return registerCleasCompanyFranchisePayment(caseId, { statusCode: franchiseCompanyPayment.statusCode, paymentDate: franchiseCompanyPayment.paymentDate || null, documentId });
    },
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'franchise-summary'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'documents'] }); toast.success('Pago del cliente a la compañía actualizado.'); },
    onError: (error) => toast.error(error.message || 'No pude actualizar el pago a la compañía.'),
  });
  const cleasNumberDisplay = nroCleas?.trim() ? nroCleas : 'Sin número de CLEAS cargado';
  const unfavorableFranchiseSettlement = deriveUnfavorableFranchiseSettlement({
    agreedQuote: cleasAgreedAmount,
    franchise: cleasFranchiseDistribution?.franchiseAmount,
    amountRequiredByCompany: cleasFranchiseDistribution?.companyRequiredAmount,
  });
  const cleasAmountToBill = unfavorableFranchiseSettlement.amountToBillCompany;
  const franchiseClientAmount = Math.max(0, toAmount(franchiseSummaryQuery.data?.customerPendingAmount));
  const requestedClientPayment = clientPaymentRequest ?? localClientPaymentRequest;
  const activeClientPaymentRequest = (isGranizo || isFavorableFranchise) && requestedClientPayment?.concept === 'FRANQUICIA' ? null : requestedClientPayment;

  useEffect(() => {
    if (!activeClientPaymentRequest) return;
    setForm((current) => ({ ...current, amount: activeClientPaymentRequest.amount || '', cancelacionTipo: activeClientPaymentRequest.concept, movementAt: new Date().toISOString().slice(0, 16) }));
    setShowPaymentModal(true);
  }, [activeClientPaymentRequest]);

  // Los comprobantes de PARTICULAR deben reflejar el presupuesto y resumen canónicos.
  const budgetItems = budget?.items ?? [];
  const itemLaborTotal = useMemo(() => budgetItems.reduce((sum, item) => sum + toAmount(item.laborAmount || 0), 0), [budgetItems]);
  const itemPartsTotal = useMemo(() => budgetItems.reduce((sum, item) => sum + toAmount(item.partValue || 0), 0), [budgetItems]);
  const totalMO = isParticular ? toAmount(budget?.laborWithoutVat) : itemLaborTotal;
  const totalRepuestos = isParticular ? toAmount(budget?.partsTotal) : itemPartsTotal;
  const totalCotizadoParticular = toAmount(particularFinanceSummary?.quotedTotal ?? budget?.totalQuoted);

  // Total según comprobante
  const cotizadoConIva = useMemo(() => {
    if (isParticular) return comprobanteTipo === 'A' ? totalCotizadoParticular : totalMO + totalRepuestos;
    const moConIva = comprobanteTipo === 'A' ? totalMO * 1.21 : totalMO;
    return moConIva + totalRepuestos;
  }, [comprobanteTipo, isParticular, totalCotizadoParticular, totalMO, totalRepuestos]);

  const pagado = toAmount(particularFinanceSummary?.customerPaid || 0);
  const pendiente = Math.max(0, cotizadoConIva - pagado);
  const clientPaymentPendingAmount = activeClientPaymentRequest?.amount != null
    ? toAmount(activeClientPaymentRequest.amount)
    : isParticular
      ? pendiente
      : null;
  const fillClientPaymentWithPendingAmount = () => {
    if (clientPaymentPendingAmount == null) {
      toast.error('No se puede determinar el saldo pendiente para este pago.');
      return;
    }
    if (clientPaymentPendingAmount <= 0) {
      toast.error('No hay saldo pendiente que completar.');
      return;
    }
    setForm((current) => ({ ...current, amount: String(clientPaymentPendingAmount) }));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const monto = toAmount(form.amount);
      if (monto <= 0) { toast.error('Ingresá un monto mayor a 0.'); throw new Error(); }
      if (activeClientPaymentRequest?.concept === 'FRANQUICIA' && monto > toAmount(activeClientPaymentRequest.amount)) {
        toast.error('El pago no puede superar la franquicia pendiente.');
        throw new Error();
      }
      // Si factura=SI, crear recibo primero
      let receiptId = null;
      if (form.factura === 'SI') {
        if (!canCreateReceipts) throw new Error('No tenés permiso para emitir comprobantes.');
        const totalConIva = comprobanteTipo === 'A' ? monto : monto;
        const neto = comprobanteTipo === 'A' ? monto / 1.21 : monto;
        const iva = comprobanteTipo === 'A' ? monto - neto : 0;
        const receipt = await createReceipt(caseId, {
          receiptTypeCode: 'FACTURA',
          receiptNumber: form.facturaNumero || 'S/N',
          receiverBusinessName: form.razonSocial || caseDetail.principalCustomerName || 'Consumidor Final',
          issuedDate: new Date().toISOString().slice(0, 10),
          taxableNet: Math.round(neto * 100) / 100,
          vatAmount: Math.round(iva * 100) / 100,
          total: monto,
          comprobanteFiscal: comprobanteTipo,
          notes: form.reason || null,
        });
        receiptId = receipt.id;
      }
      // Crear movimiento
      if (activeClientPaymentRequest?.concept === 'TRABAJOS_EXTRAS') {
        return registerExtraBudgetPayment(caseId, {
          expectedVersion: activeClientPaymentRequest.expectedVersion,
          amount: monto,
          movementAt: form.movementAt,
          paymentMethodCode: form.paymentMethodCode,
          paymentMethodDetail: form.paymentMethodDetail || null,
          receiptId,
          reason: form.reason || null,
          externalReference: form.externalReference || null,
        });
      }
      if (isUnfavorableFranchise && activeClientPaymentRequest?.concept === 'FRANQUICIA') return registerCleasCustomerFranchisePayment(caseId, { amount: monto, movementAt: form.movementAt, paymentMethodCode: form.paymentMethodCode, paymentMethodDetail: form.paymentMethodDetail || null, receiptId, externalReference: form.externalReference || null, reason: form.reason || null });
      return createFinancialMovement(caseId, {
        receiptId,
        movementTypeCode: 'INGRESO',
        flowOriginCode: 'CLIENTE',
        counterpartyTypeCode: 'PERSONA',
        counterpartyPersonId: caseDetail.principalCustomerPersonId,
        counterpartyCompanyId: null,
        movementAt: form.movementAt,
        grossAmount: monto,
        netAmount: monto,
        paymentMethodCode: form.paymentMethodCode,
        paymentMethodDetail: form.paymentMethodDetail || null,
        cancellationTypeCode: activeClientPaymentRequest?.concept ?? form.cancelacionTipo,
        advancePayment: form.advancePayment === 'SI',
        bonification: form.cancelacionTipo === 'BONIFICACION',
        reason: form.reason || null,
        externalReference: form.externalReference || null,
        retentions: [],
        applications: [],
      });
    },
    onSuccess: async () => {
      clientPaymentSubmittingRef.current = false;
      await queryClient.invalidateQueries({ queryKey: ['cases'] });
      await queryClient.invalidateQueries({ queryKey: ['panel'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'financial-movements'] });
       await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'receipts'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'finance', 'payment-breakdown'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'franchise-summary'] });
      await queryClient.invalidateQueries({ queryKey: extraBudgetQueryKey(caseId) });
      await onSaved?.();
      setShowPaymentModal(false);
      setLocalClientPaymentRequest(null);
      onClientPaymentRequestHandled?.();
      toast.success(form.factura === 'SI' ? 'Pago y factura registrados.' : 'Pago registrado.');
      setForm((c) => ({ ...c, amount: '', reason: '', externalReference: '', paymentMethodDetail: '', bonificacionMonto: '', bonificacionMotivo: '', razonSocial: '', facturaNumero: '' }));
    },
    onError: (error) => { clientPaymentSubmittingRef.current = false; toast.error(error.message || 'No pude registrar el pago.'); },
  });

  const comprobanteIntentMutation = useMutation({
    mutationFn: (type) => selectParticularComprobanteIntent(caseId, type),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
      await onSaved?.();
    },
    onError: (error) => toast.error(error.message || 'No pude guardar el tipo de comprobante.'),
  });

  const [ciaPayment, setCiaPayment] = useState(newCompanyPayment);
  const [workshopRetentions, setWorkshopRetentions] = useState(newCompanyPayment().retentions);
  const ciaPaymentMutation = useMutation({
    mutationFn: (payload) => createFinancialMovement(caseId, payload),
    onSuccess: async () => { companyPaymentSubmittingRef.current = false; await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'financial-movements'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'finance', 'payment-breakdown'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'third-party', 'company-payment-summary'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'insurance-processing'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] }); await onSaved?.(); toast.success('Pago de la Cía. registrado.'); setCiaPayment(newCompanyPayment()); },
    onError: (error) => { companyPaymentSubmittingRef.current = false; toast.error(error.message || 'No pude registrar el pago de la compañía.'); },
  });

  const thirdPartyCompanyPaymentSummaryQuery = useQuery({ queryKey: ['cases', String(caseId), 'third-party', 'company-payment-summary'], queryFn: () => getThirdPartyWorkshopCompanyPaymentSummary(caseId), enabled: isThirdPartyWorkshop });
  const thirdPartyRetentionsQuery = useQuery({ queryKey: ['cases', String(caseId), 'third-party', 'retentions'], queryFn: () => getThirdPartyWorkshopRetentions(caseId), enabled: isThirdPartyWorkshop });
  const thirdPartyCompanyPaymentSummary = thirdPartyCompanyPaymentSummaryQuery.data;
  useEffect(() => {
    if (!isThirdPartyWorkshop || !thirdPartyRetentionsQuery.data) return;
    const persisted = new Map((thirdPartyRetentionsQuery.data.retentions ?? []).map((retention) => [retention.retentionTypeCode, retention]));
    setWorkshopRetentions(COMPANY_RETENTIONS.map(({ retentionTypeCode }) => ({ retentionTypeCode, amount: persisted.get(retentionTypeCode)?.amount ?? '', detail: persisted.get(retentionTypeCode)?.detail ?? '' })));
  }, [isThirdPartyWorkshop, thirdPartyRetentionsQuery.data]);
  const workshopRetentionsMutation = useMutation({
    mutationFn: () => saveThirdPartyWorkshopRetentions(caseId, { expectedVersion: thirdPartyRetentionsQuery.data?.version ?? 0, retentions: workshopRetentions.filter((retention) => toAmount(retention.amount) > 0).map((retention) => ({ retentionTypeCode: retention.retentionTypeCode, amount: toAmount(retention.amount), detail: retention.detail.trim() || null })) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'third-party', 'retentions'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'third-party', 'company-payment-summary'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] }); await onSaved?.(); toast.success('Retenciones guardadas.'); },
    onError: (error) => toast.error(error.message || 'No pude guardar las retenciones.'),
  });

  // ── Derived for insurance / third-party workshop ──
  const ciaMovements = (movementsQuery.data ?? []).filter(m => m.movementTypeCode === 'INGRESO' && m.flowOriginCode === 'ASEGURADORA' && m.counterpartyTypeCode === 'COMPANIA' && m.cancellationTypeCode === 'COMPANIA' && (!isThirdPartyWorkshop || String(m.counterpartyCompanyId) === String(thirdPartyQuery.data?.thirdPartyCompanyId)));
  const ciaNetDeposited = (movementsQuery.data ?? []).filter(m => m.flowOriginCode === 'ASEGURADORA' && m.counterpartyTypeCode === 'COMPANIA' && m.cancellationTypeCode === 'COMPANIA').reduce((total, movement) => total + (['INGRESO', 'AJUSTE'].includes(movement.movementTypeCode) ? toAmount(movement.netAmount) : -toAmount(movement.netAmount)), 0);
  const fallbackCiaPaid = ciaMovements.reduce((sum, m) => sum + toAmount(m.netAmount || 0), 0);
  const fallbackAmountToPay = toAmount(isGranizo ? processing?.agreedAmount : processing?.amountToBillCompany || processing?.agreedAmount || 0);
  const insurerBreakdown = paymentBreakdownQuery.data?.insurer;
  const amountToPay = isThirdPartyWorkshop ? toAmount(thirdPartyCompanyPaymentSummary?.agreedAmount) : toAmount(insurerBreakdown?.total ?? fallbackAmountToPay);
  const ciaTotalPaid = isThirdPartyWorkshop ? toAmount(thirdPartyCompanyPaymentSummary?.validPaymentsNetAmount) : toAmount(insurerBreakdown?.paid ?? fallbackCiaPaid);
  const ciaPending = isThirdPartyWorkshop ? toAmount(thirdPartyCompanyPaymentSummary?.netCompanyBalance) : toAmount(insurerBreakdown?.pending ?? Math.max(0, fallbackAmountToPay - fallbackCiaPaid));
  const accumulatedCompanyRetentions = isThirdPartyWorkshop ? toAmount(thirdPartyCompanyPaymentSummary?.validRetentionsAmount) : 0;
  const companyRetentionsAmount = ciaPayment.retentions.reduce((total, retention) => total + toAmount(retention.amount), 0);
  const companyNetAmount = Math.max(0, toAmount(ciaPayment.amount) - companyRetentionsAmount);
  const updateCompanyRetention = (index, field, value) => setCiaPayment((current) => ({ ...current, retentions: current.retentions.map((retention, retentionIndex) => retentionIndex === index ? { ...retention, [field]: value } : retention) }));
  const updateWorkshopRetention = (index, field, value) => setWorkshopRetentions((current) => current.map((retention, retentionIndex) => retentionIndex === index ? { ...retention, [field]: value } : retention));

  const paymentStatus = useMemo(() => {
    const estimated = processing?.estimatedPaymentDate;
    if (!estimated) return processing?.paymentStatusCode === 'COBRADO' ? 'Cobrado' : processing?.paymentStatusCode === 'NO_APLICA' ? 'No aplica' : 'Pendiente';
    const today = new Date().toISOString().slice(0, 10);
    const hasPayment = ciaTotalPaid >= amountToPay && amountToPay > 0;
    if (!hasPayment) return today > estimated ? 'Atrasado' : 'Pendiente';
    const payments = ciaMovements.filter(m => m.movementAt);
    const lastPaymentDate = payments.length > 0
      ? payments.reduce((latest, m) => (m.movementAt > latest ? m.movementAt : latest), '').slice(0, 10)
      : null;
    return lastPaymentDate && lastPaymentDate > estimated ? 'Atrasado' : 'A tiempo';
  }, [processing?.estimatedPaymentDate, processing?.paymentStatusCode, ciaPending, ciaTotalPaid, amountToPay, ciaMovements]);

  const paymentStatusColor = paymentStatus === 'A tiempo' || paymentStatus === 'Cobrado'
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
    : paymentStatus === 'Atrasado'
    ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400'
    : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400';

  if (isThirdPartyLawyer) {
    const legal = legalCaseQuery.data;
    const legalMovements = (movementsQuery.data ?? []).filter((movement) => movement.flowOriginCode === 'LEGAL');
    const workshopRecoverables = (legalRecoverablesQuery.data ?? []).filter((item) => item.sumsToWorkshop);
    const collected = workshopRecoverables.filter((item) => item.collectionStatusCode === 'COBRADO');
    return <section className="mt-5 space-y-5" aria-label="Pagos del abogado">
      <div className="rounded-3xl border border-border/70 bg-card p-5"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Receipt className="h-5 w-5" /></div><h4 className="text-lg font-semibold">Pagos del expediente legal</h4><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"><MiniCard label={legal?.instanceCode === 'JUDICIAL' ? 'N.º CUIJ' : 'N.º de siniestro'} value={legal?.instanceCode === 'JUDICIAL' ? legal?.cuij || 'Pendiente' : caseInsuranceQuery.data?.claimNumber || 'Pendiente'} /><MiniCard label="Importe total manual" value={formatCurrency(legal?.totalProceedsAmount)} highlight /><MiniCard label="Rubros cobrados para Taller" value={`${collected.length} de ${workshopRecoverables.length}`} /></div><p className="mt-4 text-sm text-muted-foreground">Los cobros de rubros se registran desde Detalle de rubros. Cada rubro genera un único movimiento LEGAL auditable; no se muestra firma de conforme del cliente.</p></div>
      <div className="rounded-3xl border border-border/70 bg-card p-5"><h4 className="text-lg font-semibold">Pagos asociados</h4>{legalMovements.length ? <div className="mt-4 space-y-2">{legalMovements.map((movement) => <div key={movement.id} className="flex justify-between rounded-xl border border-border/60 px-3 py-2 text-sm"><span>{movement.reason || 'Cobro legal'}</span><span>{formatCurrency(movement.netAmount)}</span></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Todavía no hay pagos legales asociados.</p>}</div>
    </section>;
  }

  return (
    <>
    <div className="mt-5 space-y-5">
      {/* Resumen */}
       <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Receipt className="h-5 w-5" /></div>
        <h4 className="text-lg font-semibold">Pagos</h4>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
           <MiniCard label="Cliente" value={caseDetail.principalCustomerName || '—'} />
           <MiniCard label="Vehículo" value={caseDetail.principalVehiclePlate || '—'} />
           {isCleas ? <MiniCard label="N.º de CLEAS" value={cleasNumberDisplay} /> : null}
            {!isTodoRiesgo ? <MiniCard label="Cotizado (según cpte.)" value={formatCurrency(cotizadoConIva)} highlight /> : null}
           {!isTodoRiesgo ? <MiniCard label="Pendiente" value={formatCurrency(pendiente)} highlight={pendiente > 0} variant={pendiente <= 0 ? 'success' : 'warning'} /> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/50 px-3 py-1 text-xs">Pagado: {formatCurrency(pagado)}</span>
          {particularFinanceSummary?.hasAdvancePayment ? <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-400">Tiene seña</span> : null}
          {particularFinanceSummary?.paidInFull ? <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-400"><CheckCircle className="h-3.5 w-3.5" />Pago total</span> : null}
        </div>
        </div>

       {isParticular && budget?.particularDecision?.decisionCode === 'ACEPTADO' ? <div className="rounded-3xl border border-primary/30 bg-primary/5 p-5" aria-label="Presupuesto pendiente de cobro">
         <h4 className="text-lg font-semibold">Presupuesto aceptado pendiente de cobro</h4>
         <div className="mt-4 grid gap-3 md:grid-cols-2"><MiniCard label="Importe acordado" value={formatCurrency(budget.particularDecision.agreedAmount)} highlight /><MiniCard label="Alcance" value={budget.particularDecision.acceptanceTypeCode === 'PARCIAL' ? 'Aceptación parcial' : 'Aceptación total'} /></div>
         {budget.particularDecision.observation ? <p className="mt-4 text-sm text-muted-foreground">Observación: {budget.particularDecision.observation}</p> : null}
         <p className="mt-4 text-sm text-muted-foreground">Pendiente de cobro. Registrar el pago efectivo desde “Nuevo pago”; esta obligación no se contabiliza como pago realizado.</p>
       </div> : null}

       {/* ── Facturación y pago de la Compañía ── */}
        {isCompanyManaged ? (
         <>
         <div className="rounded-3xl border border-border/70 bg-card p-5">
           <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></div>
            <h4 className="text-lg font-semibold">{isThirdPartyWorkshop ? 'Facturación a la compañía' : 'Facturación'}</h4>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <MiniCard label={isThirdPartyWorkshop ? 'Monto acordado con la Cía.' : 'A facturar Cía.'} value={formatCurrency(amountToPay)} highlight />
              <MiniCard label={isThirdPartyWorkshop ? 'Provisión de repuestos' : 'Estado de franquicia'} value={isThirdPartyWorkshop ? thirdPartyQuery.data?.partsProvisionModeCode?.replaceAll('_', ' ') || 'Sin definir' : franchiseQuery.data?.franchiseStatusCode?.replaceAll('_', ' ') || 'Sin definir'} />
           </div>
         </div>
         <div className="rounded-3xl border border-border/70 bg-card p-5">
             <h4 className="text-lg font-semibold">{isThirdPartyWorkshop ? 'Cobro de compañía' : 'Pagos'}</h4>
            <div className="mt-4 grid gap-3 md:grid-cols-4">
              <MiniCard label={isThirdPartyWorkshop ? 'Cobrado neto' : 'Monto bruto'} value={formatCurrency(ciaTotalPaid)} />
              <MiniCard label={isThirdPartyWorkshop ? 'Retenciones acumuladas' : 'Monto depositado'} value={formatCurrency(isThirdPartyWorkshop ? accumulatedCompanyRetentions : ciaNetDeposited)} />
              <MiniCard label={isThirdPartyWorkshop ? 'Saldo neto Cía.' : 'Pendiente Cía.'} value={formatCurrency(ciaPending)} highlight={ciaPending > 0} />
             <div className="space-y-1"><span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Estado</span><span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${paymentStatusColor}`}>{paymentStatus}</span></div>
           </div>
           <div className="mt-4 grid gap-3 md:grid-cols-3">
              {!isThirdPartyWorkshop ? <Field label="Fecha estimada de pago">
                <Input type="date" value={processing?.estimatedPaymentDate ?? ''}
                onChange={async (e) => {
                  await requestJson(`/cases/${caseId}/insurance-processing`, { method: 'PATCH', body: JSON.stringify({ expectedVersion: processing?.version ?? 0, estimatedPaymentDate: e.target.value || null }) });
                  queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'insurance-processing'] });
                 }} />
              </Field> : null}
             <Field label="Fecha real de pago"><Input type="date" value={ciaMovements.reduce((latest, movement) => movement.movementAt && movement.movementAt > latest ? movement.movementAt : latest, '').slice(0, 10)} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /></Field>
           </div>
          <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Registrar pago de la Cía.</p>
            <div className="grid gap-3 md:grid-cols-3">
               <Field label="Bruto que cancela"><Input type="number" min="0" max={ciaPending} step="0.01" value={ciaPayment.amount} onChange={(e) => setCiaPayment((c) => ({ ...c, amount: e.target.value }))} /></Field>
              <Field label="Fecha"><Input type="datetime-local" value={ciaPayment.movementAt} onChange={(e) => setCiaPayment((c) => ({ ...c, movementAt: e.target.value }))} /></Field>
              <Field label="Neto depositado"><Input value={formatCurrency(companyNetAmount)} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /></Field>
            </div>
              <div className="mt-3"><Button type="button" variant="outline" onClick={() => { if (ciaPending <= 0) { toast.error('No hay saldo pendiente de la compañía para completar.'); return; } setCiaPayment((current) => ({ ...current, amount: String(ciaPending) })); }}>Paga el total</Button></div>
              {!isThirdPartyWorkshop ? <div className="mt-4 rounded-2xl border border-border/60 p-4">
               <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold">Retenciones</p></div></div>
               {ciaPayment.retentions.map((retention, index) => <div key={retention.retentionTypeCode} className="mt-3 grid gap-3 md:grid-cols-[1fr_150px_1fr]">
                 <Input value={COMPANY_RETENTIONS[index].label} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" />
                 <Input aria-label={`Monto ${COMPANY_RETENTIONS[index].label}`} type="number" min="0" step="0.01" value={retention.amount} onChange={(event) => updateCompanyRetention(index, 'amount', event.target.value)} />
                 <Input aria-label={`Detalle ${COMPANY_RETENTIONS[index].label}`} value={retention.detail} onChange={(event) => updateCompanyRetention(index, 'detail', event.target.value)} placeholder="Detalle opcional" />
               </div>)}
              {companyRetentionsAmount > toAmount(ciaPayment.amount) ? <p role="alert" className="mt-3 text-xs text-destructive">Las retenciones no pueden superar el bruto que cancela.</p> : null}
             </div> : null}
             <div className="mt-4 flex justify-end"><Button onClick={() => { if (ciaPaymentMutation.isPending || companyPaymentSubmittingRef.current) return; const m = toAmount(ciaPayment.amount); const companyId = isThirdPartyWorkshop ? thirdPartyQuery.data?.thirdPartyCompanyId : insurerBreakdown?.companyId ?? caseInsuranceQuery.data?.insuranceCompanyId; if (m <= 0) { toast.error('Ingresá un monto.'); return; } if (m > ciaPending) { toast.error('El pago no puede superar el saldo pendiente de la compañía.'); return; } if (companyRetentionsAmount > m) { toast.error('Las retenciones no pueden superar el bruto que cancela.'); return; } if (!companyId) { toast.error(isThirdPartyWorkshop ? 'El caso no tiene compañía contraparte configurada.' : 'El caso no tiene compañía aseguradora configurada.'); return; } companyPaymentSubmittingRef.current = true; ciaPaymentMutation.mutate({ movementTypeCode: 'INGRESO', flowOriginCode: 'ASEGURADORA', counterpartyTypeCode: 'COMPANIA', counterpartyPersonId: null, counterpartyCompanyId: companyId, movementAt: ciaPayment.movementAt, grossAmount: m, netAmount: isThirdPartyWorkshop ? m : companyNetAmount, paymentMethodCode: ciaPayment.paymentMethodCode, paymentMethodDetail: null, cancellationTypeCode: 'COMPANIA', advancePayment: false, bonification: false, reason: isThirdPartyWorkshop ? 'Pago de compañía contraparte' : 'Pago de compañía', externalReference: null, retentions: isThirdPartyWorkshop ? [] : ciaPayment.retentions.filter((retention) => retention.retentionTypeCode && toAmount(retention.amount) > 0).map((retention) => ({ retentionTypeCode: retention.retentionTypeCode, amount: toAmount(retention.amount), detail: retention.detail.trim() || null })), applications: [] }); }} disabled={ciaPaymentMutation.isPending}><Save className="mr-1.5 h-4 w-4" />Guardar pago de la compañía</Button></div>
          </div>
           {ciaMovements.length > 0 ? <div className="mt-3"><p className="text-xs text-muted-foreground">{ciaMovements.length} pago(s) de la Cía.</p></div> : null}
         </div>
         {isThirdPartyWorkshop ? <div className="rounded-3xl border border-primary/30 bg-card p-5">
           <h4 className="text-lg font-semibold">Retenciones</h4>
           <p className="mt-1 text-sm text-muted-foreground">Planilla independiente del cobro de compañía. Guardar, editar o quitar una retención no crea ni modifica movimientos de pago.</p>
           <div className="mt-4 grid gap-3 md:grid-cols-5">
             <MiniCard label="Acordado bruto" value={formatCurrency(amountToPay)} highlight />
             <MiniCard label="Retenciones acumuladas" value={formatCurrency(accumulatedCompanyRetentions)} />
             <MiniCard label="Neto exigible" value={formatCurrency(Math.max(0, amountToPay - accumulatedCompanyRetentions))} />
             <MiniCard label="Pagos netos válidos" value={formatCurrency(ciaTotalPaid)} />
             <MiniCard label="Saldo pendiente" value={formatCurrency(ciaPending)} highlight={ciaPending > 0} />
           </div>
           {workshopRetentions.map((retention, index) => <div key={retention.retentionTypeCode} className="mt-3 grid gap-3 md:grid-cols-[1fr_150px_1fr]">
             <Input value={COMPANY_RETENTIONS[index].label} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" />
             <Input aria-label={`Monto independiente ${COMPANY_RETENTIONS[index].label}`} type="number" min="0" step="0.01" value={retention.amount} onChange={(event) => updateWorkshopRetention(index, 'amount', event.target.value)} />
             <Input aria-label={`Detalle independiente ${COMPANY_RETENTIONS[index].label}`} value={retention.detail} onChange={(event) => updateWorkshopRetention(index, 'detail', event.target.value)} placeholder="Detalle opcional" />
           </div>)}
           <div className="mt-4 flex justify-end"><Button type="button" onClick={() => workshopRetentionsMutation.mutate()} disabled={workshopRetentionsMutation.isPending}><Save className="mr-1.5 h-4 w-4" />Guardar retenciones</Button></div>
         </div> : null}
          </>
       ) : null}

       {isCleas && cleasScope !== 'franchise' && cleasDirection !== 'unfavorable' && !blockCleasPayments ? <CleasInvoicePanel caseId={caseId} onSaved={onSaved} /> : null}

       {isCleas && !blockCleasPayments ? <CleasCompanyPaymentPanel caseId={caseId} receipts={receiptsQuery.data ?? []} onSaved={onSaved} /> : null}

      {/* Comprobante + Formulario */}
        {!blockCleasPayments && !isInsurance && !isFavorableFranchise && canCreatePayments ? (
         <div className="rounded-3xl border border-border/70 bg-card p-5">
           <div className="flex items-center justify-between">
             <h5 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">Nuevo pago</h5>
             <Button size="sm" onClick={() => setShowPaymentModal(true)}>+ Registrar pago</Button>
           </div>
         </div>
       ) : null}

          {isTodoRiesgo ? <div className="rounded-3xl border border-border/70 bg-card p-5" aria-label="Pagos del cliente">
           <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Cliente</p><h4 className="mt-1 text-lg font-semibold">Franquicia del cliente</h4><p className="mt-1 text-sm text-muted-foreground">Este saldo canónico corresponde solo a la franquicia. Los trabajos adicionales se gestionan por separado en Pagos adicionales del cliente.</p></div>
            {toAmount(paymentBreakdownQuery.data?.client?.franchisePending) > 0 ? <><div className="mt-4 grid gap-3 md:grid-cols-2"><MiniCard label="Franquicia pendiente del cliente" value={formatCurrency(paymentBreakdownQuery.data.client.franchisePending)} highlight /><MiniCard label="Acción disponible" value="Registrar pago de franquicia" /></div>{canCreatePayments ? <div className="mt-4"><Button variant="outline" onClick={() => setLocalClientPaymentRequest({ concept: 'FRANQUICIA', amount: String(paymentBreakdownQuery.data.client.franchisePending) })}>Registrar pago de franquicia</Button></div> : null}</> : <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">No hay franquicia pendiente de pago a cargo del cliente.</div>}
        </div> : null}

        {isUnfavorableFranchise && franchiseSummaryQuery.data ? (
          <Card className="rounded-3xl border-border/70 p-5">
            <h4 className="text-lg font-semibold">A cargo del cliente</h4>
            <p className="mt-1 text-sm text-muted-foreground">Cobranza independiente del pago y las retenciones de la aseguradora.</p>
             <div className="mt-4 grid gap-4 md:grid-cols-5">
              <MiniCard label="A facturar Cía." value={formatCurrency(cleasAmountToBill)} highlight />
              <MiniCard label="Franquicia exigida por Cía." value={formatCurrency(franchiseSummaryQuery.data.companyRequiredAmount)} />
              <MiniCard label="A cargo del cliente" value={formatCurrency(franchiseSummaryQuery.data.customerChargeAmount)} highlight />
              <MiniCard label="Estado de cobro" value={franchiseSummaryQuery.data.customerCollectionStatusCode === 'COBRADO' ? 'Cobrado' : 'Pendiente'} variant={franchiseSummaryQuery.data.customerCollectionStatusCode === 'COBRADO' ? 'success' : 'warning'} />
              <MiniCard label="Fecha de cobro" value={franchiseSummaryQuery.data.customerCollectionDate || 'Sin cobro total'} />
            </div>
            {unfavorableFranchiseSettlement.quotationInsufficient ? <p role="alert" className="mt-3 text-sm text-destructive">La cotización no cubre la franquicia pendiente. El importe a facturar a la compañía se ajustó a $0 y el saldo del cliente requiere revisión antes de continuar.</p> : null}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {franchiseClientAmount > 0 ? <Button type="button" data-testid="cleas-customer-franchise-payment" onClick={() => setLocalClientPaymentRequest({ concept: 'FRANQUICIA', amount: String(franchiseClientAmount) })}>+ Registrar pago al taller</Button> : null}
               <Select aria-label="Estado pago a compañía" value={franchiseCompanyPayment.statusCode} onChange={(event) => setFranchiseCompanyPayment((current) => ({ ...current, statusCode: event.target.value }))} options={[{ value: 'PENDIENTE', label: 'Pendiente' }, { value: 'COBRADO', label: 'Cobrado' }, { value: 'NO_APLICA', label: 'No aplica' }]} />
               <Input aria-label="Fecha pago a compañía" type="date" value={franchiseCompanyPayment.paymentDate} onChange={(event) => setFranchiseCompanyPayment((current) => ({ ...current, paymentDate: event.target.value }))} />
               <Select aria-label="Comprobante pago cliente a compañía" value={franchiseCompanyPayment.documentId} onChange={(event) => setFranchiseCompanyPayment((current) => ({ ...current, documentId: event.target.value, proofFile: null }))} options={[{ value: '', label: 'Sin comprobante documental' }, ...customerCompanyPaymentProofs.map((document) => ({ value: String(document.documentId), label: document.fileName || `Documento #${document.documentId}` }))]} />
               <Input aria-label="Subir comprobante pago cliente a compañía" type="file" onChange={(event) => setFranchiseCompanyPayment((current) => ({ ...current, proofFile: event.target.files?.[0] ?? null, documentId: '' }))} />
              <Button type="button" data-testid="cleas-customer-company-payment" variant="outline" disabled={franchiseCompanyPaymentMutation.isPending} onClick={() => franchiseCompanyPaymentMutation.mutate()}>Guardar pago cliente → Cía.</Button>
            </div>
         </Card>
       ) : null}

      {/* Modal: Registrar pago */}
       <Dialog open={!blockCleasPayments && showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Registrar pago" description={<>{`Cliente: ${caseDetail?.principalCustomerName || ''} — ${caseDetail?.principalVehiclePlate || ''}`}{isCleas ? <><br /><span>N.º de CLEAS: {cleasNumberDisplay}</span></> : null}</>} scrollable>

         {/* Tipo de comprobante */}
        <div className="mb-5 rounded-2xl border border-border/60 bg-background/70 p-4">
          <Label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tipo de comprobante</Label>
          <div className="flex flex-wrap gap-2">
            {COMPROBANTE_TYPES.map((ct) => (
              <button key={ct.value} type="button" onClick={() => { setComprobanteTipo(ct.value); if (isParticular) comprobanteIntentMutation.mutate(ct.value); }}
                className={`rounded-2xl border px-4 py-2 text-sm font-medium transition ${
                  comprobanteTipo === ct.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border/60 bg-background text-foreground hover:border-primary/30'
                }`}>
                {ct.label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {isParticular && comprobanteTipo === 'A'
              ? `Total cotizado: ${formatCurrency(cotizadoConIva)}`
              : comprobanteTipo === 'A'
                ? `MO: ${formatCurrency(totalMO)} + IVA 21%: ${formatCurrency(totalMO * 0.21)} + Repuestos: ${formatCurrency(totalRepuestos)} = Total: ${formatCurrency(cotizadoConIva)}`
                : `MO: ${formatCurrency(totalMO)} + Repuestos: ${formatCurrency(totalRepuestos)} = Total: ${formatCurrency(cotizadoConIva)}`}
          </p>
        </div>

        {/* Formulario */}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Monto"><Input type="number" min="0" max={activeClientPaymentRequest?.concept === 'FRANQUICIA' ? activeClientPaymentRequest.amount : undefined} step="0.01" value={form.amount} onChange={(e) => setForm((c) => ({ ...c, amount: e.target.value }))} placeholder={cotizadoConIva > 0 ? `Ej: ${Math.round(cotizadoConIva)}` : '0'} /></Field>
          <Field label="Fecha y hora"><Input type="datetime-local" value={form.movementAt} onChange={(e) => setForm((c) => ({ ...c, movementAt: e.target.value }))} /></Field>
          <Field label="Seña"><Select value={form.advancePayment} onChange={(e) => setForm((c) => ({ ...c, advancePayment: e.target.value }))} options={[{ value: 'NO', label: 'No' }, { value: 'SI', label: 'Sí' }]} /></Field>
          <Field label="Cancela saldo"><Select value={form.cancelacionTipo} disabled={Boolean(activeClientPaymentRequest)} onChange={(e) => setForm((c) => ({ ...c, cancelacionTipo: e.target.value }))} options={activeClientPaymentRequest ? [{ value: activeClientPaymentRequest.concept, label: activeClientPaymentRequest.concept === 'TRABAJOS_EXTRAS' ? 'Trabajos extras' : 'Franquicia' }] : CANCELACION_TYPES} /></Field>
          <Field label="Modo"><Select value={form.paymentMethodCode} onChange={(e) => setForm((c) => ({ ...c, paymentMethodCode: e.target.value }))} options={PAYMENT_METHODS} /></Field>
          <Field label="Factura"><Select value={form.factura} onChange={(e) => setForm((c) => ({ ...c, factura: e.target.value }))} options={[{ value: 'NO', label: 'No' }, { value: 'SI', label: 'Sí' }]} /></Field>
        </div>
        <div className="mt-3"><Button type="button" variant="outline" size="sm" onClick={fillClientPaymentWithPendingAmount}>Paga el total</Button></div>

        {/* Condicional: Bonificación */}
        {form.cancelacionTipo === 'BONIFICACION' ? (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Field label="Monto bonificación"><Input type="number" min="0" step="0.01" value={form.bonificacionMonto} onChange={(e) => setForm((c) => ({ ...c, bonificacionMonto: e.target.value }))} /></Field>
            <Field label="Fecha bonificación"><Input type="date" value={form.bonificacionFecha} onChange={(e) => setForm((c) => ({ ...c, bonificacionFecha: e.target.value }))} /></Field>
            <Field label="Motivo bonificación"><Input value={form.bonificacionMotivo} onChange={(e) => setForm((c) => ({ ...c, bonificacionMotivo: e.target.value }))} placeholder="¿Por qué se descontó?" /></Field>
          </div>
        ) : null}

        {/* Condicional: Otro medio de pago */}
        {form.paymentMethodCode === 'OTRO' ? (
          <div className="mt-4">
            <Field label="Detalle del medio de pago"><Input value={form.paymentMethodDetail} onChange={(e) => setForm((c) => ({ ...c, paymentMethodDetail: e.target.value }))} placeholder="Describí el medio de pago" /></Field>
          </div>
        ) : (
          <div className="mt-4">
            <Field label="Detalle medio de pago (opcional)"><Input value={form.paymentMethodDetail} onChange={(e) => setForm((c) => ({ ...c, paymentMethodDetail: e.target.value }))} placeholder="Ej: últimos 4 dígitos, n° de cheque" /></Field>
          </div>
        )}

        {/* Condicional: Factura */}
        {form.factura === 'SI' ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Field label="Razón social"><Input value={form.razonSocial} onChange={(e) => setForm((c) => ({ ...c, razonSocial: e.target.value }))} placeholder="Nombre o razón social" /></Field>
            <Field label="N° factura"><Input value={form.facturaNumero} onChange={(e) => setForm((c) => ({ ...c, facturaNumero: e.target.value }))} placeholder="Número de factura" /></Field>
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Referencia externa"><Input value={form.externalReference} onChange={(e) => setForm((c) => ({ ...c, externalReference: e.target.value }))} placeholder="N° de operación, cheque, etc." /></Field>
          <Field label="Motivo / notas"><Textarea rows={3} value={form.reason} onChange={(e) => setForm((c) => ({ ...c, reason: e.target.value }))} placeholder="Detalle del pago" /></Field>
        </div>

        <div className="mt-5 flex gap-3">
          <Button variant="outline" className="flex-1" onClick={() => { setShowPaymentModal(false); setLocalClientPaymentRequest(null); onClientPaymentRequestHandled?.(); }}>Cancelar</Button>
          <Button className="flex-1" onClick={() => { if (saveMutation.isPending || clientPaymentSubmittingRef.current) return; clientPaymentSubmittingRef.current = true; saveMutation.mutate(); }} disabled={saveMutation.isPending || !caseDetail.principalCustomerPersonId}><Save className="mr-1.5 h-4 w-4" />Registrar pago</Button>
        </div>
      </Dialog>

      {/* Historial */}
      <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h5 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">Historial de movimientos</h5>
        </div>
        {lacksGlobalExceptionalFinanceScope ? <p role="alert" className="mt-3 text-sm text-destructive">No tenés alcance administrativo global para anular pagos u operar movimientos financieros excepcionales.</p> : null}
        {(movementsQuery.data ?? []).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">Sin movimientos registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                   <th className="px-3 py-3 text-left">Fecha</th>
                   <th className="px-3 py-3 text-left">Pagador</th>
                   <th className="px-3 py-3 text-left">Tipo</th>
                   <th className="px-3 py-3 text-left">Concepto</th>
                  <th className="px-3 py-3 text-right">Monto</th>
                  <th className="px-3 py-3 text-left">Medio</th>
                   <th className="px-3 py-3 text-left">Estado / anulación</th>
                   <th className="px-3 py-3 text-left">Comprobante / notas</th>
                  <th className="px-3 py-3 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {(movementsQuery.data ?? []).map((m) => (
                  <tr key={m.id} className="border-b border-border/40 hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3 font-medium">{m.movementAt?.slice(0, 16).replace('T', ' ')}</td>
                     <td className="px-3 py-3">{m.flowOriginCode === 'ASEGURADORA' ? 'Compañía' : 'Cliente'}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${m.movementTypeCode === 'INGRESO' ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' : 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-400'}`}>{m.movementTypeCode}</span>
                      </td>
                     <td className="px-3 py-3 text-muted-foreground">{m.reason || m.externalReference || m.cancellationTypeCode || '—'}</td>
                     <td className="px-3 py-3 text-right font-medium">{formatCurrency(m.netAmount)}</td>
                    <td className="px-3 py-3 text-muted-foreground">{m.paymentMethodCode || '—'}</td>
                     <td className="px-3 py-3">{m.cancellationTypeCode ? <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{m.cancellationTypeCode}</span> : '—'}</td>
                     <td className="px-3 py-3 text-xs text-muted-foreground max-w-[150px] truncate">{m.movementTypeCode === 'EGRESO' ? `Anulado: ${m.reason || 'sí'}` : 'Vigente'}</td>
                     <td className="px-3 py-3 text-xs text-muted-foreground max-w-[150px] truncate">{m.receiptId ? `Recibo #${m.receiptId}` : m.externalReference || m.reason || '—'}</td>
                    <td className="px-3 py-3">
                      {!blockCleasPayments ? (
                      <div className="flex items-center gap-1">
                        <button type="button" className="rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition hover:bg-primary/10 hover:text-primary" title="Descargar comprobante" onClick={async () => {
                          const stored = readStoredAuth();
                          const url = getClientPaymentPdfUrl(caseId, caseDetail?.principalCustomerName || 'Cliente', caseDetail?.principalVehiclePlate || '', comprobanteTipo, m.netAmount || 0, m.reason || '', '', '');
                          const res = await fetch(url, { headers: { Authorization: `Bearer ${stored?.accessToken}` } });
                          if (!res.ok) { toast.error('No se pudo generar el PDF.'); return; }
                          const blob = await res.blob();
                          const a = document.createElement('a');
                          a.href = URL.createObjectURL(blob);
                          a.download = `comprobante-${m.id}.pdf`;
                          a.click();
                        }}><FileDown className="mr-1 h-3.5 w-3.5" />Descargar comprobante</button>
                         {canHandleExceptionalFinance ? <button type="button" className="rounded-lg px-2 py-1 text-[11px] text-muted-foreground transition hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950" title="Anular pago"
                          onClick={() => setCancelMovement(m)}><Ban className="mr-1 h-3.5 w-3.5" />Anular</button>
                         : null}
                      </div>
                     ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recibos emitidos */}
      {(receiptsQuery.data ?? []).length > 0 ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
          <h5 className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">Recibos / Facturas emitidas</h5>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-3 py-3 text-left">Tipo</th>
                  <th className="px-3 py-3 text-left">Número</th>
                  <th className="px-3 py-3 text-left">Cliente</th>
                  <th className="px-3 py-3 text-left">Fecha</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="px-3 py-3 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {(receiptsQuery.data ?? []).map((r) => (
                  <tr key={r.id} className="border-b border-border/40 hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3"><span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{r.comprobanteFiscal ? `Factura ${r.comprobanteFiscal}` : r.receiptTypeCode}</span></td>
                    <td className="px-3 py-3 font-medium">{r.receiptNumber}</td>
                    <td className="px-3 py-3 text-muted-foreground">{r.receiverBusinessName}</td>
                    <td className="px-3 py-3 text-muted-foreground">{r.issuedDate}</td>
                    <td className="px-3 py-3 text-right font-medium">{formatCurrency(r.total)}</td>
                    <td className="px-3 py-3">
                     {!blockCleasPayments ? (
                      <a href={getReceiptPdfUrl(r.id)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-primary transition hover:bg-primary/10" title="Descargar PDF">
                        <FileDown className="h-4 w-4" />PDF
                      </a>
                     ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

    </div>

    {/* Confirmación anular pago */}
    <Dialog open={!!cancelMovement} onClose={() => setCancelMovement(null)} title="¿Anular este pago?" description="Se registrará un egreso por el mismo monto para revertir el movimiento.">
      <div className="mt-4 flex gap-3">
        <Button variant="outline" className="flex-1" onClick={() => setCancelMovement(null)}>Cancelar</Button>
        {canHandleExceptionalFinance ? <Button variant="destructive" className="flex-1" onClick={async () => {
          const m = cancelMovement;
          setCancelMovement(null);
          try {
            if (isCleas && m.flowOriginCode === 'ASEGURADORA' && m.cancellationTypeCode === 'COMPANIA') {
              await annulCleasCompanyPayment(caseId, m.id);
              await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'summary'] });
            } else if (isUnfavorableFranchise && m.flowOriginCode === 'CLIENTE' && m.cancellationTypeCode === 'FRANQUICIA') {
              await annulCleasCustomerFranchisePayment(caseId, m.id);
              await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'franchise-summary'] });
            } else {
              await createFinancialMovement(caseId, {
                movementTypeCode: 'EGRESO', flowOriginCode: m.flowOriginCode || 'CLIENTE',
                counterpartyTypeCode: m.counterpartyTypeCode || 'PERSONA',
                counterpartyPersonId: m.counterpartyPersonId || null, counterpartyCompanyId: m.counterpartyCompanyId || null,
                movementAt: new Date().toISOString(),
                grossAmount: m.netAmount, netAmount: m.netAmount,
                paymentMethodCode: m.paymentMethodCode || null,
                cancellationTypeCode: m.cancellationTypeCode || null, advancePayment: false, bonification: false,
                reason: `Anulación de pago #${m.id}`, externalReference: null, retentions: [], applications: [],
              });
            }
            await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'financial-movements'] });
             await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
             await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'finance', 'payment-breakdown'] });
            await onSaved?.();
            toast.success('Pago anulado.');
          } catch (e) { toast.error(e.message || 'No se pudo anular el pago.'); }
        }}>Anular pago</Button> : null}
      </div>
    </Dialog>
    </>
  );
};

const MiniCard = ({ label, value, highlight, variant }) => (
  <div className={`rounded-2xl border px-4 py-3 ${variant === 'success' ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/30' : variant === 'warning' ? 'border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/30' : 'border-border/60 bg-background/70'}`}>
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className={`mt-1 text-lg font-semibold ${highlight ? 'text-primary' : ''}`}>{value}</p>
  </div>
);

const CleasCompanyPaymentPanel = ({ caseId, receipts, onSaved }) => {
  const queryClient = useQueryClient();
  const summaryQuery = useQuery({
    queryKey: ['cases', String(caseId), 'cleas', 'summary'],
    queryFn: () => getCleasCompanyPaymentSummary(caseId),
  });
  const documentsQuery = useQuery({
    queryKey: ['cases', String(caseId), 'documents'],
    queryFn: () => requestJson(`/cases/${caseId}/documents`),
  });
  const documentCategoriesQuery = useQuery({
    queryKey: ['documents', 'catalogs'],
    queryFn: () => requestJson('/documents/catalogs'),
  });
  const financeCatalogsQuery = useQuery({ queryKey: ['finance', 'catalogs'], queryFn: getFinanceCatalogs });
  const movementsQuery = useQuery({ queryKey: ['cases', String(caseId), 'financial-movements'], queryFn: () => listFinancialMovements(caseId) });
  const processingQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'processing'], queryFn: () => requestJson(`/cases/${caseId}/cleas/processing`) });
  const [form, setForm] = useState({
    amount: '',
    movementAt: new Date().toISOString().slice(0, 16),
    paymentMethodCode: 'TRANSFERENCIA',
    receiptId: '',
    documentId: '',
    proofFile: null,
    retentions: [],
    externalReference: '',
    reason: '',
  });
  const paymentMutation = useMutation({
    mutationFn: async () => {
      let documentId = form.documentId ? Number(form.documentId) : null;
      if (form.proofFile) {
        const paymentProofCategory = (documentCategoriesQuery.data?.categories ?? []).find((category) => category.code === 'COMPROBANTE_PAGO_CLEAS');
        if (!paymentProofCategory) throw new Error('No está disponible la categoría Comprobante de pago CLEAS.');
        const document = await uploadFileResumably({ file: form.proofFile, metadata: { caseId, categoryId: paymentProofCategory.id, originCode: 'CLEAS', observations: form.proofFile.name } });
        documentId = document.id;
      }
      if (!documentId) throw new Error('Seleccioná o subí el comprobante de pago CLEAS.');
      return registerCleasCompanyPayment(caseId, {
        amount: toAmount(form.amount),
        movementAt: form.movementAt,
        paymentMethodCode: form.paymentMethodCode,
        paymentMethodDetail: null,
        receiptId: form.receiptId ? Number(form.receiptId) : null,
        documentId,
        retentions: form.retentions
          .filter((retention) => retention.retentionTypeCode && toAmount(retention.amount) > 0)
          .map((retention) => ({ retentionTypeCode: retention.retentionTypeCode, amount: toAmount(retention.amount), detail: retention.detail.trim() || null })),
        externalReference: form.externalReference || null,
        reason: form.reason || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'summary'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'financial-movements'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'documents'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
      await onSaved?.();
      setForm({ amount: '', movementAt: new Date().toISOString().slice(0, 16), paymentMethodCode: 'TRANSFERENCIA', receiptId: '', documentId: '', proofFile: null, retentions: [], externalReference: '', reason: '' });
      toast.success('Pago CLEAS de la compañía registrado.');
    },
    onError: (error) => toast.error(error.message || 'No pude registrar el pago de la compañía.'),
  });
  const pdfMutation = useMutation({
    mutationFn: async () => ({ blob: await downloadCleasLiquidationPdf(caseId) }),
    onSuccess: ({ blob }) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `liquidacion-cleas-${caseId}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    },
    onError: (error) => toast.error(error.message || 'No pude generar el PDF de liquidación CLEAS.'),
  });

  if (summaryQuery.isLoading) return null;
  if (summaryQuery.isError) {
    return <div role="alert" className="rounded-3xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">{summaryQuery.error.message}</div>;
  }

  const summary = summaryQuery.data;
  if (!summary) return null;
  const pendingGrossAmount = toAmount(summary.pendingGrossAmount ?? summary.pendingAmount);
  const companyMovements = (movementsQuery.data ?? []).filter((movement) => movement.flowOriginCode === 'ASEGURADORA' && movement.cancellationTypeCode === 'COMPANIA' && movement.movementTypeCode === 'INGRESO');
  const actualPaymentDate = companyMovements.reduce((latest, movement) => movement.movementAt && movement.movementAt > latest ? movement.movementAt : latest, '').slice(0, 10);
  const estimatedPaymentDate = processingQuery.data?.estimatedPaymentDate;
  const paymentTiming = pendingGrossAmount <= 0 && actualPaymentDate
    ? (!estimatedPaymentDate || actualPaymentDate <= estimatedPaymentDate ? 'A tiempo' : 'Atrasado')
    : (estimatedPaymentDate && estimatedPaymentDate < new Date().toISOString().slice(0, 10) ? 'Atrasado' : 'Pendiente');
  const grossAmount = toAmount(form.amount);
  const retentionsAmount = form.retentions.reduce((total, retention) => total + toAmount(retention.amount), 0);
  const netAmount = Math.max(0, grossAmount - retentionsAmount);
  const paymentProofCategory = (documentCategoriesQuery.data?.categories ?? []).find((category) => category.code === 'COMPROBANTE_PAGO_CLEAS');
  const paymentProofs = (documentsQuery.data ?? []).filter((document) => String(document.categoryId) === String(paymentProofCategory?.id));
  const retentionTypes = financeCatalogsQuery.data?.retentionTypeCodes ?? [];
  const canSubmit = grossAmount > 0 && grossAmount <= pendingGrossAmount && retentionsAmount <= grossAmount && Boolean(form.documentId || form.proofFile) && !paymentMutation.isPending;

  const updateRetention = (index, field, value) => setForm((current) => ({
    ...current,
    retentions: current.retentions.map((retention, retentionIndex) => retentionIndex === index ? { ...retention, [field]: value } : retention),
  }));

  return (
    <Card data-testid="cleas-company-payment-panel" className="rounded-3xl border-border/70 p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></div><h4 className="text-lg font-semibold">Pago de compañía CLEAS</h4></div>
        <Button data-testid="cleas-liquidation-pdf" variant="outline" size="sm" onClick={() => pdfMutation.mutate()} disabled={pdfMutation.isPending}><FileDown className="mr-1.5 h-4 w-4" />Liquidación PDF</Button>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MiniCard label="Acordado" value={formatCurrency(summary.agreedAmount)} highlight />
        <MiniCard label="Bruto cancelado" value={formatCurrency(summary.paidGrossAmount ?? summary.paidAmount)} />
        <MiniCard label="Neto depositado" value={formatCurrency(summary.paidAmount)} />
        <MiniCard label="Saldo bruto" value={formatCurrency(pendingGrossAmount)} highlight={pendingGrossAmount > 0} />
       <MiniCard label="Estado del pago" value={pendingGrossAmount <= 0 ? 'Pagado' : toAmount(summary.paidGrossAmount ?? summary.paidAmount) > 0 ? 'Pago parcial' : 'Pendiente'} variant={pendingGrossAmount <= 0 ? 'success' : 'warning'} />
       <MiniCard label="Retenciones de este pago" value={formatCurrency(retentionsAmount)} />
       <MiniCard label="Fecha real" value={actualPaymentDate || 'Sin cobro'} />
       <MiniCard label="Fecha estimada" value={estimatedPaymentDate || 'Sin fecha'} />
       <MiniCard label="A tiempo / atrasado" value={paymentTiming} variant={paymentTiming === 'A tiempo' ? 'success' : paymentTiming === 'Atrasado' ? 'warning' : undefined} />
      </div>
      {pendingGrossAmount > 0 ? (
        <>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Bruto que cancela"><Input type="number" min="0" max={pendingGrossAmount} step="0.01" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} /></Field>
          <Field label="Neto depositado"><Input value={formatCurrency(netAmount)} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /></Field>
          <Field label="Fecha y hora del pago"><Input type="datetime-local" value={form.movementAt} onChange={(event) => setForm((current) => ({ ...current, movementAt: event.target.value }))} /></Field>
          <Field label="Medio de pago"><Select value={form.paymentMethodCode} onChange={(event) => setForm((current) => ({ ...current, paymentMethodCode: event.target.value }))} options={PAYMENT_METHODS} /></Field>
          <Field label="Factura asociada (opcional)"><Select value={form.receiptId} onChange={(event) => setForm((current) => ({ ...current, receiptId: event.target.value }))} options={[{ value: '', label: 'Sin factura asociada' }, ...receipts.filter((receipt) => receipt.receiptTypeCode === 'FACTURA').map((receipt) => ({ value: String(receipt.id), label: `${receipt.receiptNumber} - ${formatCurrency(receipt.total)}` }))]} /></Field>
          <Field label="Comprobante existente"><Select value={form.documentId} onChange={(event) => setForm((current) => ({ ...current, documentId: event.target.value, proofFile: null }))} options={[{ value: '', label: 'Seleccionar comprobante...' }, ...paymentProofs.map((document) => ({ value: String(document.documentId), label: document.fileName || `Documento #${document.documentId}` }))]} /></Field>
          <Field label="O subir comprobante CLEAS"><Input type="file" onChange={(event) => setForm((current) => ({ ...current, proofFile: event.target.files?.[0] ?? null, documentId: '' }))} /></Field>
          <Field label="Referencia externa"><Input value={form.externalReference} onChange={(event) => setForm((current) => ({ ...current, externalReference: event.target.value }))} /></Field>
          <Field label="Notas"><Textarea rows={3} value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} /></Field>
        </div>
         <div className="mt-3"><Button type="button" variant="outline" onClick={() => setForm((current) => ({ ...current, amount: String(pendingGrossAmount) }))}>Paga el total</Button></div>
         <div className="mt-4 rounded-2xl border border-border/60 p-4">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">Retenciones</p><Button type="button" size="sm" variant="outline" onClick={() => setForm((current) => ({ ...current, retentions: [...current.retentions, { retentionTypeCode: retentionTypes[0]?.code ?? '', amount: '', detail: '' }] }))} disabled={!retentionTypes.length}>Agregar retención</Button></div>
          {form.retentions.map((retention, index) => <div key={index} className="mt-3 grid gap-3 md:grid-cols-[1fr_150px_1fr_auto]">
            <Select aria-label={`Tipo de retención ${index + 1}`} value={retention.retentionTypeCode} onChange={(event) => updateRetention(index, 'retentionTypeCode', event.target.value)} options={[{ value: '', label: 'Tipo de retención...' }, ...retentionTypes.map((type) => ({ value: type.code, label: type.name || type.code }))]} />
            <Input aria-label={`Monto retención ${index + 1}`} type="number" min="0" step="0.01" value={retention.amount} onChange={(event) => updateRetention(index, 'amount', event.target.value)} />
            <Input aria-label={`Detalle retención ${index + 1}`} value={retention.detail} onChange={(event) => updateRetention(index, 'detail', event.target.value)} placeholder="Detalle opcional" />
            <Button type="button" variant="ghost" onClick={() => setForm((current) => ({ ...current, retentions: current.retentions.filter((_, retentionIndex) => retentionIndex !== index) }))}>Quitar</Button>
          </div>)}
          {!retentionTypes.length ? <p className="mt-3 text-xs text-muted-foreground">No hay tipos de retención activos disponibles.</p> : null}
          {retentionsAmount > grossAmount ? <p role="alert" className="mt-3 text-xs text-destructive">Las retenciones no pueden superar el bruto que cancela.</p> : null}
        </div>
        <div className="mt-4 flex justify-end"><Button data-testid="cleas-company-payment-submit" disabled={!canSubmit} onClick={() => paymentMutation.mutate()}><Save className="mr-1.5 h-4 w-4" />Registrar pago de compañía</Button></div>
        </>
      ) : <p className="mt-4 text-sm text-muted-foreground">La compañía no tiene saldo pendiente.</p>}
    </Card>
  );
};

const CleasInvoicePanel = ({ caseId, onSaved }) => {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const hasExceptionalFinancePermission = session?.authorities?.includes('finanza.excepcional.modificar') ?? false;
  const canCreateCreditNotes = hasExceptionalFinancePermission && hasGlobalAdminScope(session);
  const lacksGlobalCreditNoteScope = hasExceptionalFinancePermission && !hasGlobalAdminScope(session);
  const summaryQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'summary'], queryFn: () => getCleasCompanyPaymentSummary(caseId) });
  const planQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'financial-plan'], queryFn: () => getCleasFinancialPlan(caseId) });
  const insuranceQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'insurance'], queryFn: () => requestJson(`/cases/${caseId}/cleas/insurance`) });
  const processingQuery = useQuery({ queryKey: ['cases', String(caseId), 'cleas', 'processing'], queryFn: () => requestJson(`/cases/${caseId}/cleas/processing`) });
  const receiptsQuery = useQuery({ queryKey: ['cases', String(caseId), 'receipts'], queryFn: () => listReceipts(caseId) });
  const [form, setForm] = useState({ fiscalTypeCode: 'A', salePoint: '0001', fiscalNumber: '', receiverBusinessName: '', issuedDate: new Date().toISOString().slice(0, 10) });
  const [creditForm, setCreditForm] = useState({ originalReceiptId: '', fiscalTypeCode: 'A', salePoint: '0001', fiscalNumber: '', issuedDate: new Date().toISOString().slice(0, 10), amount: '' });
  const receipts = receiptsQuery.data ?? [];
  const invoices = receipts.filter((receipt) => receipt.receiptTypeCode === 'FACTURA');
  const creditNotes = receipts.filter((receipt) => receipt.receiptTypeCode === 'NOTA_CREDITO');
  const selectedInvoice = invoices.find((invoice) => String(invoice.id) === creditForm.originalReceiptId);
  const [plan, setPlan] = useState({ billableCompanyId: '', signedConformity: false });
  useEffect(() => {
    if (!planQuery.data) return;
    setPlan({ billableCompanyId: planQuery.data.billableCompanyId ? String(planQuery.data.billableCompanyId) : '', signedConformity: Boolean(planQuery.data.signedConformity) });
  }, [planQuery.data]);
  const planMutation = useMutation({
    mutationFn: () => saveCleasFinancialPlan(caseId, { billableCompanyId: Number(plan.billableCompanyId), signedConformity: plan.signedConformity }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'financial-plan'] }); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'cleas', 'summary'] }); toast.success('Plan financiero CLEAS guardado.'); },
    onError: (error) => toast.error(error.message || 'No pude guardar el plan financiero CLEAS.'),
  });
  const invoiceMutation = useMutation({
    mutationFn: () => createReceipt(caseId, {
      receiptTypeCode: 'FACTURA', receiptNumber: fiscalReceiptDisplayNumber(form.salePoint, form.fiscalNumber), receiverBusinessName: form.receiverBusinessName.trim(), issuedDate: form.issuedDate,
      taxableNet: toAmount(summaryQuery.data.agreedAmount), vatAmount: 0, total: toAmount(summaryQuery.data.agreedAmount), comprobanteFiscal: form.fiscalTypeCode, notes: null,
      fiscalTypeCode: form.fiscalTypeCode, salePoint: form.salePoint, fiscalNumber: form.fiscalNumber,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'receipts'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
      await onSaved?.();
      setForm({ fiscalTypeCode: 'A', salePoint: '0001', fiscalNumber: '', receiverBusinessName: '', issuedDate: new Date().toISOString().slice(0, 10) });
      toast.success('Factura CLEAS registrada.');
    },
    onError: (error) => toast.error(error.message || 'No pude registrar la factura CLEAS.'),
  });
  const creditMutation = useMutation({
    mutationFn: () => createReceipt(caseId, {
      receiptTypeCode: 'NOTA_CREDITO', receiptNumber: fiscalReceiptDisplayNumber(creditForm.salePoint, creditForm.fiscalNumber), receiverBusinessName: selectedInvoice.receiverBusinessName,
      issuedDate: creditForm.issuedDate, taxableNet: toAmount(creditForm.amount), vatAmount: 0, total: toAmount(creditForm.amount),
      comprobanteFiscal: creditForm.fiscalTypeCode, notes: null, originalReceiptId: selectedInvoice.id,
      fiscalTypeCode: creditForm.fiscalTypeCode, salePoint: creditForm.salePoint, fiscalNumber: creditForm.fiscalNumber,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'receipts'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] });
      await onSaved?.();
      setCreditForm({ originalReceiptId: '', fiscalTypeCode: 'A', salePoint: '0001', fiscalNumber: '', issuedDate: new Date().toISOString().slice(0, 10), amount: '' });
      toast.success('Nota de crédito registrada.');
    },
    onError: (error) => toast.error(error.message || 'No pude registrar la nota de crédito.'),
  });

  if (summaryQuery.isLoading || receiptsQuery.isLoading || planQuery.isLoading || insuranceQuery.isLoading || processingQuery.isLoading) return null;

  const processing = processingQuery.data;
  const ownCompanyId = insuranceQuery.data?.insuranceCompanyId;
  const thirdPartyCompanyId = insuranceQuery.data?.thirdPartyCompanyId;
  const companies = [
    ownCompanyId ? { value: String(ownCompanyId), label: 'Compañía propia' } : null,
    thirdPartyCompanyId ? { value: String(thirdPartyCompanyId), label: 'Compañía del tercero' } : null,
  ].filter(Boolean);
  const agreedAmount = toAmount(summaryQuery.data?.agreedAmount ?? processing?.agreedAmount);
  const hasValidFiscalIdentity = (currentForm) => /^\d{4}$/.test(currentForm.salePoint) && /^\d{8}$/.test(currentForm.fiscalNumber);
  const canSubmit = Boolean(planQuery.data?.billableCompanyId) && agreedAmount > 0 && hasValidFiscalIdentity(form) && Boolean(form.receiverBusinessName.trim()) && Boolean(form.issuedDate) && !invoiceMutation.isPending;

  return (
  <Card data-testid="cleas-invoice-panel" className="rounded-3xl border-border/70 p-5">
    <h4 className="text-lg font-semibold">Facturación</h4>
    <div className="mt-4 rounded-2xl border border-border/60 bg-background/70 p-4">
      <p className="text-sm font-semibold">Plan financiero CLEAS A FAVOR</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Compañía facturable"><Select value={plan.billableCompanyId} onChange={(event) => setPlan((current) => ({ ...current, billableCompanyId: event.target.value }))} options={[{ value: '', label: 'Seleccionar...' }, ...companies]} /></Field>
        <MiniCard label="N.º siniestro / CLEAS" value={`${insuranceQuery.data?.claimNumber || 'Sin siniestro'} / ${insuranceQuery.data?.cleasNumber || 'Sin CLEAS'}`} />
        <MiniCard label="Importe a facturar" value={formatCurrency(agreedAmount)} highlight />
        <MiniCard label="Fecha acuerdo" value={processing?.agreementDate || 'Sin fecha'} />
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={plan.signedConformity} onChange={(event) => setPlan((current) => ({ ...current, signedConformity: event.target.checked }))} />Firma conforme</label>
      <div className="mt-3"><Button type="button" variant="outline" disabled={!plan.billableCompanyId || planMutation.isPending} onClick={() => planMutation.mutate()}>Guardar compañía facturable</Button></div>
    </div>
    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Field label="Monto acordado"><Input value={formatCurrency(agreedAmount)} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /></Field>
      <Field label="Tipo fiscal"><Select value={form.fiscalTypeCode} onChange={(event) => setForm((current) => ({ ...current, fiscalTypeCode: event.target.value }))} options={['A', 'B', 'C', 'M', 'E'].map((value) => ({ value, label: `Factura ${value}` }))} /></Field>
      <Field label="Punto de venta"><Input inputMode="numeric" maxLength="4" value={form.salePoint} onChange={(event) => setForm((current) => ({ ...current, salePoint: event.target.value }))} /></Field>
      <Field label="Número fiscal"><Input inputMode="numeric" maxLength="8" value={form.fiscalNumber} onChange={(event) => setForm((current) => ({ ...current, fiscalNumber: event.target.value }))} /></Field>
      <Field label="Razón social"><Input value={form.receiverBusinessName} onChange={(event) => setForm((current) => ({ ...current, receiverBusinessName: event.target.value }))} /></Field>
      <Field label="Fecha de emisión"><Input type="date" value={form.issuedDate} onChange={(event) => setForm((current) => ({ ...current, issuedDate: event.target.value }))} /></Field>
      <MiniCard label="Pasado a pagos" value={processing?.passedToPaymentsAt || 'Pendiente'} />
      <MiniCard label="Fecha estimada de pago" value={processing?.estimatedPaymentDate || 'Sin fecha'} />
    </div>
    <div className="mt-5"><Button type="button" disabled={!canSubmit} onClick={() => invoiceMutation.mutate()}>+ Registrar factura</Button></div>
    {lacksGlobalCreditNoteScope ? <p role="alert" className="mt-3 text-sm text-destructive">No tenés alcance administrativo global para registrar notas de crédito.</p> : null}
    {invoices.length > 0 && canCreateCreditNotes ? <div className="mt-5 rounded-2xl border border-border/60 p-4"><p className="text-sm font-semibold">Nota de crédito parcial</p><div className="mt-3 grid gap-3 md:grid-cols-4"><Select aria-label="Factura a acreditar" value={creditForm.originalReceiptId} onChange={(event) => setCreditForm((current) => { const invoice = invoices.find((item) => String(item.id) === event.target.value); return { ...current, originalReceiptId: event.target.value, fiscalTypeCode: invoice?.fiscalTypeCode ?? current.fiscalTypeCode, salePoint: invoice?.salePoint ?? current.salePoint }; })} options={[{ value: '', label: 'Seleccionar factura...' }, ...invoices.map((invoice) => ({ value: String(invoice.id), label: `${invoice.receiptNumber} - ${formatCurrency(invoice.total)}` }))]} /><Input aria-label="Tipo fiscal nota de crédito" value={creditForm.fiscalTypeCode} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /><Input aria-label="Punto de venta nota de crédito" value={creditForm.salePoint} readOnly className="cursor-not-allowed bg-muted/60 text-muted-foreground" /><Input aria-label="Número fiscal nota de crédito" inputMode="numeric" maxLength="8" value={creditForm.fiscalNumber} onChange={(event) => setCreditForm((current) => ({ ...current, fiscalNumber: event.target.value }))} /><Input aria-label="Monto nota de crédito" type="number" min="0" step="0.01" value={creditForm.amount} onChange={(event) => setCreditForm((current) => ({ ...current, amount: event.target.value }))} /><Input aria-label="Fecha nota de crédito" type="date" value={creditForm.issuedDate} onChange={(event) => setCreditForm((current) => ({ ...current, issuedDate: event.target.value }))} /></div><div className="mt-3"><Button type="button" variant="outline" disabled={!selectedInvoice || !hasValidFiscalIdentity(creditForm) || toAmount(creditForm.amount) <= 0 || creditMutation.isPending} onClick={() => creditMutation.mutate()}>Registrar nota de crédito</Button></div></div> : null}
    <div className="mt-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Facturas del caso</p>
       {invoices.length === 0 ? <p className="text-sm text-muted-foreground">Sin facturas registradas.</p> : <ul className="space-y-2">{invoices.map((invoice) => {
         const associatedCredits = creditNotes.filter((creditNote) => creditNote.originalReceiptId === invoice.id);
         const creditedTotal = associatedCredits.reduce((total, creditNote) => total + toAmount(creditNote.total), 0);
         const outstandingBalance = Math.max(0, toAmount(invoice.total) - creditedTotal);
         return <li key={invoice.id} className="rounded-2xl border border-border/60 px-4 py-3 text-sm">
           <div className="flex flex-wrap justify-between gap-2"><span>{invoice.receiptNumber} - {invoice.receiverBusinessName}</span><strong>Total facturado: {formatCurrency(invoice.total)}</strong></div>
           <div className="mt-2 grid gap-2 text-muted-foreground sm:grid-cols-3"><span>Total acreditado: {formatCurrency(creditedTotal)}</span><span>Saldo vigente: {formatCurrency(outstandingBalance)}</span><span>NC asociadas: {associatedCredits.length ? associatedCredits.map((creditNote) => creditNote.receiptNumber).join(', ') : '—'}</span></div>
         </li>;
       })}</ul>}
    </div>
  </Card>
  );
};

const Field = ({ label, children }) => {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      {cloneElement(children, { id })}
    </div>
  );
};

const Select = ({ options, ...props }) => (
  <select className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" {...props}>
    {options.map((option) => (
      <option key={option.value} value={option.value}>{option.label}</option>
    ))}
  </select>
);
