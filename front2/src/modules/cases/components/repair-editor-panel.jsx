import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus2, CarFront, Clock, Download, Flag, ImagePlus, Lock, PackagePlus, Pencil, Printer, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { createRepairAppointment, createVehicleIntake, createVehicleOutcome, deleteRepairAppointment, getOperationCatalogs, listRepairAppointments, listVehicleIntakes, listVehicleOutcomes, updateRepairAppointment, updateVehicleIntake } from '@/modules/cases/api/operations-api';
import { createRepairPartReceipt, deleteCasePart, deleteRepairPartReceipt, downloadRepairPartLabel, getPartsCatalogs, listRepairParts, resolvePartReconciliationWarning, updateRepairPart, updateRepairPartReceipt } from '@/modules/cases/api/parts-api';
import { requestJson } from '@/shared/api/http-client';
import { useSession } from '@/modules/auth/providers/session-provider';
import { hasGlobalAdminScope } from '@/modules/auth/lib/global-admin-scope';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { ProviderSelector } from '@/modules/cases/components/provider-selector';
import { ProviderCreateDialog } from '@/modules/cases/components/provider-create-dialog';
import { DocumentsSection } from '@/modules/cases/components/documents-section';
import { formatVehicleOutcome } from '@/modules/cases/lib/format-vehicle-outcome';
import { uploadFileResumably } from '@/modules/cases/api/resumable-file-upload-api';
import { Dialog } from '@/shared/ui/dialog';
import { getThirdParty } from '@/modules/cases/api/third-party-api';
import { useBatchFileUpload } from '@/shared/hooks/use-batch-file-upload';
import { BatchFileUploadStatus } from '@/shared/ui/batch-file-upload-status';

const addBusinessDays = (startDateStr, days) => {
  if (!startDateStr || !days || days <= 0) return startDateStr || '';
  const d = new Date(startDateStr + 'T12:00:00');
  let added = d.getDay() !== 0 && d.getDay() !== 6 ? 1 : 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d.toISOString().slice(0, 10);
};

const createAppointmentState = (appointment) => ({
  appointmentDate: appointment?.appointmentDate || new Date().toISOString().slice(0, 10),
  appointmentTime: appointment?.appointmentTime || '09:00',
  estimatedDays: appointment?.estimatedDays?.toString?.() || '3',
  estimatedExitDate: appointment?.estimatedExitDate || addBusinessDays(appointment?.appointmentDate, appointment?.estimatedDays),
  statusCode: 'PENDIENTE',
  followUpStatusCode: appointment?.followUpStatusCode || '',
  reentry: appointment?.reentry ? 'SI' : 'NO',
  notes: appointment?.notes || '',
});

const createIntakeState = (intake, fallbackVehicleId) => ({
  intakeAt: intake?.intakeAt ? intake.intakeAt.slice(0, 16) : `${new Date().toISOString().slice(0, 10)}T09:00`,
  vehicleId: intake?.vehicleId || fallbackVehicleId || '',
  mileage: intake?.mileage?.toString?.() || '0',
  estimatedExitDate: intake?.estimatedExitDate || '',
  observationDetail: intake?.observationDetail || '',
  observationCreatedAt: intake?.observationCreatedAt || null,
});

const RECEIPT_STATUS_LABELS = {
  PENDIENTE: 'Pendiente de recepción',
  PARCIAL: 'Recepción parcial',
  RECIBIDO: 'Recibido completo',
};

const APPOINTMENT_FOLLOW_UP_OPTIONS = [
  { value: 'PROBABLE_A_CONFIRMAR', label: 'Probable a confirmar' },
  { value: 'A_CONFIRMAR_CLIENTE', label: 'A confirmar cliente' },
  { value: 'CONFIRMADO', label: 'Confirmado' },
  { value: 'REPROGRAMAR', label: 'Reprogramar' },
];

const isTerminalAppointment = (appointment) => ['CANCELADO', 'CUMPLIDO'].includes(appointment.statusCode);

const createReceiptForm = (receipt) => ({
  quantity: receipt?.quantity?.toString?.() || '',
  receiptDate: receipt?.receiptDate || new Date().toISOString().slice(0, 10),
});

const hasRejectedAuthorization = (part) => part?.authorizationCode?.trim().toUpperCase() === 'RECHAZADO';
const REPAIR_PART_SAVE_CONCURRENCY = 3;

export const invalidateCaseProjection = async (queryClient, caseId) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['cases'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId)] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'workspace'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'parts'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'appointments'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'intakes'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'outcomes'] }),
    queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'insurance-processing'] }),
    queryClient.invalidateQueries({ queryKey: ['panel'] }),
  ]);
};

const appointmentSortKey = (appointment) => [
  appointment?.appointmentDate || '',
  appointment?.appointmentTime || '',
  String(appointment?.id || '').padStart(20, '0'),
].join('|');

export const updateWorkspaceLatestAppointment = (workspace, savedAppointment) => {
  if (!workspace || !savedAppointment) return workspace;
  const currentAppointment = workspace.latestAppointment;
  const replacesCurrent = currentAppointment?.id === savedAppointment.id
    || appointmentSortKey(savedAppointment) >= appointmentSortKey(currentAppointment);
  if (!replacesCurrent) return workspace;

  return {
    ...workspace,
    latestAppointment: savedAppointment,
    widgets: {
      ...workspace.widgets,
      repair: { ...workspace.widgets?.repair, hasAppointment: true },
    },
  };
};

export const RepairEditorPanel = ({ caseId, caseDetail, latestAppointment, latestIntake, latestOutcome, onSaved }) => {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = Number(session?.user?.id || 1);

  const operationCatalogsQuery = useQuery({ queryKey: ['operation', 'catalogs'], queryFn: getOperationCatalogs });
  const appointmentsQuery = useQuery({ queryKey: ['cases', String(caseId), 'appointments'], queryFn: () => listRepairAppointments(caseId) });
  const intakesQuery = useQuery({ queryKey: ['cases', String(caseId), 'intakes'], queryFn: () => listVehicleIntakes(caseId) });
  const outcomesQuery = useQuery({ queryKey: ['cases', String(caseId), 'outcomes'], queryFn: () => listVehicleOutcomes(caseId) });
  const auditQuery = useQuery({ queryKey: ['cases', String(caseId), 'audit'], queryFn: () => requestJson(`/cases/${caseId}/audit/events?size=100`) });
  const deletedAppointments = useMemo(
    () => (auditQuery.data ?? []).filter((event) => event.entityType === 'turno_reparacion' && event.actionCode === 'eliminar_turno'),
    [auditQuery.data],
  );

  const [appointment, setAppointment] = useState(() => createAppointmentState(latestAppointment));

  useEffect(() => { setAppointment(createAppointmentState(latestAppointment)); }, [latestAppointment]);

  useEffect(() => {
    setAppointment((c) => ({
      ...c,
      estimatedExitDate: addBusinessDays(c.appointmentDate, Number(c.estimatedDays) || 0),
    }));
  }, [appointment.appointmentDate, appointment.estimatedDays]);

  const [intakeModal, setIntakeModal] = useState(null);
  const [intakeForm, setIntakeForm] = useState({ intakeAt: '', mileage: '0', observationDetail: '' });
  const [egresoModal, setEgresoModal] = useState(null);
  const [egresoForm, setEgresoForm] = useState({ outcomeAt: '', definitive: 'SI', shouldReenter: 'NO', expectedReentryDate: '', estimatedReentryDays: '0', reentryStatusCode: '', repairedPhotosUploaded: 'NO', notes: '' });
  const [outcomeFiles, setOutcomeFiles] = useState([]);
  const [pendingOutcome, setPendingOutcome] = useState(null);
  const pendingOutcomeIdRef = useRef(null);
  const pendingOutcomeRef = useRef(null);
  const [schedulingConfirmation, setSchedulingConfirmation] = useState(null);
  const [appointmentToDelete, setAppointmentToDelete] = useState(null);
  const [appointmentToReschedule, setAppointmentToReschedule] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({ appointmentDate: '', appointmentTime: '', estimatedDays: '', notes: '' });

  const refreshWorkspace = async (message) => {
    await invalidateCaseProjection(queryClient, caseId);
    await onSaved?.();
    toast.success(message);
  };

  const synchronizeWorkspaceAppointment = (savedAppointment) => {
    queryClient.setQueryData(['cases', String(caseId), 'workspace'], (workspace) => updateWorkspaceLatestAppointment(workspace, savedAppointment));
  };

  const appointmentStatusOptions = (operationCatalogsQuery.data?.appointmentStatusCodes ?? []).map((item) => ({ value: item.code, label: item.name }));
  const reentryStatusOptions = (operationCatalogsQuery.data?.reentryStatusCodes ?? []).map((item) => ({ value: item.code, label: item.name }));

  const appointmentMutation = useMutation({
    mutationFn: ({ overridePendingParts = false, overrideMissingAgreement = false } = {}) => {
      if (!appointment.appointmentDate) { toast.error('Falta la fecha del turno.'); throw new Error(); }
      if (!appointment.estimatedDays || Number(appointment.estimatedDays) <= 0) { toast.error('Faltan los días estimados.'); throw new Error(); }
      if (!appointment.statusCode) { toast.error('Falta el estado del turno.'); throw new Error(); }
      return createRepairAppointment(caseId, {
        appointmentDate: appointment.appointmentDate, appointmentTime: appointment.appointmentTime,
        estimatedDays: Number.parseInt(appointment.estimatedDays || '0', 10) || 0,
        estimatedExitDate: appointment.estimatedExitDate || null, statusCode: appointment.statusCode, followUpStatusCode: appointment.followUpStatusCode || null, reentry: appointment.reentry === 'SI', notes: appointment.notes || null, userId, overridePendingParts, overrideMissingAgreement,
      });
    },
    onSuccess: async (savedAppointment) => { synchronizeWorkspaceAppointment(savedAppointment); await queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'audit'] }); await refreshWorkspace('Turno creado y workspace actualizado.'); },
    onError: (error) => {
      if (error.httpStatus === 409 && error.message.includes('Se requiere confirmacion para agendar:')) {
        setSchedulingConfirmation({
          missingAgreement: error.message.includes('SIN_ACUERDO'),
          pendingParts: error.message.includes('REPUESTOS_PENDIENTES'),
        });
        return;
      }
      toast.error(error.message || 'No pude crear el turno.');
    },
  });

  const updateAppointmentMutation = useMutation({
    mutationFn: ({ appointmentId, payload }) => updateRepairAppointment(appointmentId, payload),
    onSuccess: async (savedAppointment) => { synchronizeWorkspaceAppointment(savedAppointment); await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'appointments'] }); await refreshWorkspace('Estado del turno actualizado.'); },
    onError: (error) => toast.error(error.message || 'No pude actualizar el turno.'),
  });

  const deleteAppointmentMutation = useMutation({
    mutationFn: deleteRepairAppointment,
    onSuccess: async () => {
      setAppointmentToDelete(null);
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'appointments'] });
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'audit'] });
      await refreshWorkspace('Turno eliminado. Podés agendar una nueva fecha.');
    },
    onError: (error) => toast.error(error.message || 'No pude eliminar el turno.'),
  });

  const intakeMutation = useMutation({
    mutationFn: ({ intakeId, appointmentId, intakeAt, mileage, estimatedExitDate, observationDetail }) => {
      const hasObservations = Boolean(observationDetail?.trim());
      const payload = {
        appointmentId, vehicleId: Number(caseDetail.principalVehicleId), intakeAt,
        receivedByUserId: userId, deliveredByPersonId: null, mileage: Number.parseInt(mileage || '0', 10) || 0,
        fuelCode: null, estimatedExitDate: estimatedExitDate || null,
        hasObservations, observationDetail: hasObservations ? observationDetail.trim() : null,
      };
      return intakeId ? updateVehicleIntake(intakeId, payload) : createVehicleIntake(caseId, payload);
    },
    onSuccess: async (_, variables) => {
      const appt = intakeModal?.appointment;
      setIntakeModal(null);
      if (!variables.intakeId && appt) {
        await updateRepairAppointment(appt.id, {
          appointmentDate: appt.appointmentDate, appointmentTime: appt.appointmentTime,
          estimatedDays: appt.estimatedDays, estimatedExitDate: appt.estimatedExitDate,
           statusCode: 'CUMPLIDO', followUpStatusCode: appt.followUpStatusCode || null, reentry: appt.reentry || false,
          notes: appt.notes || null, userId: Number(appt.userId || userId),
        });
        await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'appointments'] });
      }
      await refreshWorkspace(variables.intakeId ? 'Ingreso actualizado.' : 'Ingreso registrado. Turno actualizado a Cumplido.');
    },
    onError: (error) => toast.error(error.message || 'No pude registrar el ingreso.'),
  });

  const uploadOutcomeFile = useCallback(async (file) => {
    const outcomeId = pendingOutcomeIdRef.current;
    if (!outcomeId) throw new Error('No se encontró el egreso para relacionar las fotos.');
    const catalogs = await requestJson('/documents/catalogs');
    const categoryId = catalogs.categories?.find((category) => category.code === 'OTRO')?.id;
    if (!categoryId) throw new Error('No está disponible la categoría documental Otro.');
    return uploadFileResumably({
      file,
      metadata: { caseId, categoryId, originCode: 'TALLER', observations: file.name },
      relation: { caseId: Number(caseId), entityType: 'EGRESO', entityId: Number(outcomeId), moduleCode: 'EGRESO_DEFINITIVO', principal: false, visibleToCustomer: false, visualOrder: 0 },
    });
  }, [caseId]);
  const finishOutcome = useCallback(async () => {
    const message = pendingOutcomeRef.current?.shouldReenter ? 'Egreso registrado. Turno de reingreso creado automáticamente.' : 'Egreso registrado.';
    setEgresoModal(null);
    setOutcomeFiles([]);
    setPendingOutcome(null);
    pendingOutcomeIdRef.current = null;
    pendingOutcomeRef.current = null;
    await refreshWorkspace(message);
  }, [refreshWorkspace]);
  const outcomeFileUpload = useBatchFileUpload({
    uploadFile: uploadOutcomeFile,
    onCompleted: async ({ uploaded, failed }) => {
      if (uploaded.length) await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'documents'] });
      if (failed.length) {
        setOutcomeFiles(failed.map(({ file }) => file));
        toast.error('Algunas fotos no se pudieron subir. Reintentá solo las fallidas.');
        return;
      }
      await finishOutcome();
    },
  });

  const outcomeMutation = useMutation({
    mutationFn: async ({ intakeId, outcomeAt, definitive, shouldReenter, expectedReentryDate, estimatedReentryDays, reentryStatusCode, repairedPhotosUploaded, notes }) => {
      const outcome = await createVehicleOutcome(caseId, {
        intakeId, outcomeAt, deliveredByUserId: userId, receivedByPersonId: null,
        definitive: definitive === 'SI', shouldReenter: shouldReenter === 'SI',
        expectedReentryDate: shouldReenter === 'SI' ? expectedReentryDate || null : null,
        estimatedReentryDays: shouldReenter === 'SI' ? Number.parseInt(estimatedReentryDays || '0', 10) || 0 : null,
        reentryStatusCode: shouldReenter === 'SI' ? reentryStatusCode || null : null,
        repairedPhotosUploaded: outcomeFiles.length > 0 || repairedPhotosUploaded === 'SI', notes: notes || null,
      });
      return outcome;
    },
    onSuccess: async (data) => {
      if (!outcomeFiles.length) {
        pendingOutcomeRef.current = data;
        setPendingOutcome(data);
        await finishOutcome();
        return;
      }
      pendingOutcomeIdRef.current = data.id;
      pendingOutcomeRef.current = data;
      setPendingOutcome(data);
      outcomeFileUpload.upload(outcomeFiles);
    },
    onError: (error) => toast.error(error.message || 'No pude registrar el egreso.'),
  });

  // Parts
  const partsQuery = useQuery({ queryKey: ['cases', String(caseId), 'parts'], queryFn: () => listRepairParts(caseId) });
  const thirdPartyQuery = useQuery({ queryKey: ['cases', String(caseId), 'third-party'], queryFn: () => getThirdParty(caseId), enabled: caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS' });
  const partsCatalogsQuery = useQuery({ queryKey: ['parts', 'catalogs'], queryFn: getPartsCatalogs });

  const statusCodeOptions = useMemo(
    () => (partsCatalogsQuery.data?.statusCodes ?? [
      { code: 'PENDIENTE', name: 'Pendiente' },
      { code: 'ENCARGADO', name: 'Encargado' },
      { code: 'RECIBIDO', name: 'Recibido' },
      { code: 'DEVOLVER', name: 'Devolver' },
    ]).map((item) => ({ value: item.code, label: item.name })),
    [partsCatalogsQuery.data?.statusCodes],
  );

  const purchasedByCodeOptions = useMemo(
    () => (partsCatalogsQuery.data?.purchasedByCodes ?? [
      { code: 'TALLER', name: 'Taller' },
      { code: 'COMPANIA', name: 'Compañía' },
      { code: 'CLIENTE', name: 'Cliente' },
      { code: 'TERCERO', name: 'Tercero' },
    ]).map((item) => ({ value: item.code, label: item.name })),
    [partsCatalogsQuery.data?.purchasedByCodes],
  );

  const paymentStatusCodeOptions = useMemo(
    () => (partsCatalogsQuery.data?.paymentStatusCodes ?? [
      { code: 'PENDIENTE', name: 'Pendiente' },
      { code: 'CANCELADO', name: 'Cancelado' },
      { code: 'PAGADO', name: 'Pagado' },
    ]).map((item) => ({ value: item.code, label: item.name })),
    [partsCatalogsQuery.data?.paymentStatusCodes],
  );

  const authorizationCodeOptions = useMemo(
    () => (partsCatalogsQuery.data?.authorizationCodes ?? []).map((item) => ({ value: item.code, label: item.name || item.code })),
    [partsCatalogsQuery.data?.authorizationCodes],
  );
  const isInsuranceRepair = ['TODO_RIESGO', 'GRANIZO', 'CLEAS'].includes(caseDetail?.caseTypeCode);
  const isThirdPartyWorkshop = caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS';
  const showPurchaseCosts = isThirdPartyWorkshop || caseDetail?.caseTypeCode === 'RECLAMO_TERCEROS_ABOGADO';
  const partsProvidedByWorkshop = !isThirdPartyWorkshop || thirdPartyQuery.data?.partsProvisionModeCode === 'TALLER';
  const supportsNoRepair = Boolean(caseDetail?.caseTypeCode);
  const canManageExceptionalRepair = hasGlobalAdminScope(session);
  const supportsUrgentRepair = ['TODO_RIESGO', 'CLEAS'].includes(caseDetail?.caseTypeCode) && caseDetail?.visibleTramiteState?.code === 'SIN_PRESENTAR';
  const isNoRepair = caseDetail?.visibleRepairState?.code === 'NO_DEBE_REPARARSE';
  const [noRepairDialog, setNoRepairDialog] = useState(null);
  const [noRepairReason, setNoRepairReason] = useState('');
  const [urgentRepairDialog, setUrgentRepairDialog] = useState(false);
  const [urgentRepairReason, setUrgentRepairReason] = useState('');

  const noRepairMutation = useMutation({
    mutationFn: ({ revert, reason }) => requestJson(`/cases/${caseId}/repair/no-repair${revert ? '/revert' : ''}`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
    onSuccess: async (_, { revert }) => {
      setNoRepairDialog(null);
      setNoRepairReason('');
      await refreshWorkspace(revert ? 'Reparación devuelta a seguimiento automático.' : 'Marcada como no debe repararse.');
    },
    onError: (error) => toast.error(error.message || 'No pude actualizar la excepción de reparación.'),
  });

  const urgentRepairMutation = useMutation({
    mutationFn: (reason) => requestJson(`/cases/${caseId}/${caseDetail?.caseTypeCode === 'CLEAS' ? 'cleas' : 'todo-riesgo'}/urgent-repaired`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: async () => { setUrgentRepairDialog(false); setUrgentRepairReason(''); await refreshWorkspace('Reparación urgente registrada.'); },
    onError: (error) => toast.error(error.message || 'No pude registrar la reparación urgente.'),
  });

  const [editMode, setEditMode] = useState(false);
  const [draftParts, setDraftParts] = useState([]);
  const [providerAssignment, setProviderAssignment] = useState(null);
  const [providerCreateOpen, setProviderCreateOpen] = useState(false);
  const [partToDelete, setPartToDelete] = useState(null);
  const [labelsUrl, setLabelsUrl] = useState(null);
  const [preparingLabels, setPreparingLabels] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subTab, setSubTab] = useState('repuestos');
  const [warningToResolve, setWarningToResolve] = useState(null);
  const [warningResolution, setWarningResolution] = useState('');
  const [receiptDialog, setReceiptDialog] = useState(null);
  const [receiptForm, setReceiptForm] = useState(() => createReceiptForm());

  const downloadLabel = async (part) => {
    try {
      const blob = await downloadRepairPartLabel(caseId, part.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `etiqueta-${caseDetail?.folderCode || caseId}-REP-${part.id}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Etiqueta de repuesto descargada.');
    } catch (error) {
      toast.error(`No pude generar la etiqueta. Los datos del repuesto no se modificaron.${error.message ? ` ${error.message}` : ''}`);
    }
  };

  useEffect(() => () => { if (labelsUrl) URL.revokeObjectURL(labelsUrl); }, [labelsUrl]);

  const printAllLabels = async () => {
    if (!parts.length || preparingLabels) return;
    const preview = window.open('', '_blank');
    if (preview) {
      preview.opener = null;
      preview.document.body.textContent = 'Preparando etiquetas…';
    }
    setPreparingLabels(true);
    setLabelsUrl(null);
    try {
      const { combineRepairLabels } = await import('@/modules/cases/lib/combine-repair-labels');
      const pdf = await combineRepairLabels(parts, (partId) => downloadRepairPartLabel(caseId, partId));
      const url = URL.createObjectURL(pdf);
      setLabelsUrl(url);
      if (preview && !preview.closed) preview.location.replace(url);
    } catch (error) {
      preview?.close();
      toast.error(error.message || 'No pude preparar las etiquetas.');
    } finally {
      setPreparingLabels(false);
    }
  };

  const deletePartMutation = useMutation({
    mutationFn: (partId) => deleteCasePart(caseId, partId),
    onSuccess: async (_, partId) => {
      queryClient.setQueryData(['cases', String(caseId), 'parts'], (current) => current?.filter((part) => part.id !== partId));
      setDraftParts((current) => current.filter((part) => part.id !== partId));
      setPartToDelete(null);
      await refreshWorkspace('Repuesto eliminado.');
    },
  });
  const canDeletePart = (part) => part.sourceType === 'MANUAL' && session?.authorities?.includes('presupuesto.crear');

  const resolveWarningMutation = useMutation({
    mutationFn: ({ partId, warningId, resolution }) => resolvePartReconciliationWarning(caseId, partId, warningId, resolution),
    onSuccess: async () => {
      setWarningToResolve(null);
      setWarningResolution('');
      await queryClient.invalidateQueries({ queryKey: ['cases', String(caseId), 'parts'] });
      toast.success('Advertencia resuelta y auditada. El repuesto se conservó sin cambios automáticos.');
    },
    onError: (error) => toast.error(error.message || 'No pude resolver la advertencia.'),
  });

  const receiptMutation = useMutation({
    mutationFn: ({ partId, receiptId, payload }) => (
      receiptId
        ? updateRepairPartReceipt(caseId, partId, receiptId, payload)
        : createRepairPartReceipt(caseId, partId, payload)
    ),
    onSuccess: async (_, variables) => {
      setReceiptDialog(null);
      await refreshWorkspace(variables.receiptId ? 'Recepción actualizada.' : 'Recepción registrada.');
    },
    onError: (error) => toast.error(error.message || 'No pude guardar la recepción.'),
  });

  const deleteReceiptMutation = useMutation({
    mutationFn: ({ partId, receiptId }) => deleteRepairPartReceipt(caseId, partId, receiptId),
    onSuccess: async () => {
      await refreshWorkspace('Recepción eliminada.');
    },
    onError: (error) => toast.error(error.message || 'No pude eliminar la recepción.'),
  });


  const parts = partsQuery.data ?? [];
  const appointments = appointmentsQuery.data ?? [];
  const intakes = intakesQuery.data ?? [];
  const hasIntakeFor = (appointmentId) => intakes.some((i) => i.appointmentId === appointmentId);
  const intakeForAppointment = (appointmentId) => intakes.find((i) => i.appointmentId === appointmentId);
  const outcomes = outcomesQuery.data ?? [];
  const appointmentById = useMemo(() => {
    const map = {};
    appointments.forEach((a) => { map[a.id] = a; });
    return map;
  }, [appointments]);

  const enterEditMode = () => {
    setDraftParts(parts.map(p => ({ ...p })));
    setEditMode(true);
  };

  const cancelEdit = () => {
    setDraftParts([]);
    setProviderAssignment(null);
    setEditMode(false);
  };

  const updateDraftField = (tempId, field, value) => {
    setDraftParts(prev => prev.map(p => (p._tempId || p.id) === tempId ? { ...p, [field]: value } : p));
  };

  const saveAllChanges = async () => {
    setSaving(true);
    try {
      const updates = [];
      for (const draft of draftParts) {
        const original = parts.find(p => p.id === draft.id);
        if (!original) continue;
        const changes = {};
        if ((draft.finalSupplier || '') !== (original.finalSupplier || '')) changes.finalSupplier = draft.finalSupplier || null;
        if ((draft.providerId || null) !== (original.providerId || null)) changes.providerId = draft.providerId || null;
        if (draft.statusCode !== original.statusCode) changes.statusCode = draft.statusCode;
        if (draft.purchasedByCode !== original.purchasedByCode) changes.purchasedByCode = draft.purchasedByCode;
        if (draft.paymentStatusCode !== original.paymentStatusCode) changes.paymentStatusCode = draft.paymentStatusCode || null;
        if ((draft.authorizationCode || null) !== (original.authorizationCode || null)) changes.authorizationCode = draft.authorizationCode || null;
        if (Number(draft.orderedQuantity || 1) !== Number(original.orderedQuantity || 1)) changes.orderedQuantity = Number(draft.orderedQuantity || 1);
        if (Object.keys(changes).length > 0) {
          updates.push({
            description: draft.description || `REP-${draft.id}`,
            save: () => updateRepairPart(caseId, draft.id, {
              finalSupplier: draft.finalSupplier || null,
              providerId: draft.providerId || null,
              authorizationCode: draft.authorizationCode || null,
              statusCode: draft.statusCode || original.statusCode,
              purchasedByCode: draft.purchasedByCode || null,
              paymentStatusCode: draft.paymentStatusCode || original.paymentStatusCode || null,
              receivedDate: original.receivedDate || null,
              used: Boolean(original.used),
              returned: Boolean(original.returned),
              orderedQuantity: Number(draft.orderedQuantity || 1),
            }),
          });
        }
      }
      const failedParts = [];
      let nextUpdate = 0;
      const saveNext = async () => {
        while (nextUpdate < updates.length) {
          const update = updates[nextUpdate++];
          try {
            await update.save();
          } catch (error) {
            failedParts.push(`${update.description}${error.message ? ` (${error.message})` : ''}`);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(REPAIR_PART_SAVE_CONCURRENCY, updates.length) }, saveNext));
      if (failedParts.length > 0) {
        throw new Error(`No se pudieron guardar ${failedParts.length} repuesto(s): ${failedParts.join(', ')}`);
      }
      await refreshWorkspace('Cambios guardados.');
      setEditMode(false);
      setDraftParts([]);
    } catch (err) {
      toast.error('Error al guardar: ' + (err.message || ''));
    } finally {
      setSaving(false);
    }
  };

  const displayParts = editMode ? draftParts : parts;
  const openWarnings = parts.flatMap((part) => (part.reconciliationWarnings || []).map((warning) => ({ ...warning, part })));

  const subTabAvailability = useMemo(() => ({
    repuestos: { enabled: true, reason: null },
    turno: { enabled: true, reason: null },
    ingreso: { enabled: !!latestAppointment?.id, reason: 'Primero creá un turno' },
    egreso: { enabled: !!latestIntake?.id, reason: 'Primero registrá un ingreso' },
    historial: { enabled: true, reason: null },
  }), [latestAppointment?.id, latestIntake?.id]);

  useEffect(() => {
    if (!subTabAvailability[subTab]?.enabled) {
      const firstAvailable = ['repuestos', 'turno', 'ingreso', 'egreso', 'historial']
        .find((k) => subTabAvailability[k]?.enabled);
      if (firstAvailable) setSubTab(firstAvailable);
    }
  }, [subTab, subTabAvailability]);

  const subTabBadges = useMemo(() => ({
    repuestos: parts.length > 0 ? 'Cargado' : null,
    turno: latestAppointment?.statusCode ? (appointmentStatusOptions.find(o => o.value === latestAppointment.statusCode)?.label || latestAppointment.statusCode) : null,
    ingreso: latestIntake ? 'Registrado' : null,
    egreso: latestOutcome ? (latestOutcome.definitive ? 'Definitivo' : 'Parcial') : null,
    historial: null,
  }), [parts.length, latestAppointment?.statusCode, latestIntake, latestOutcome, appointmentStatusOptions]);

  const subTabCompleted = useMemo(() => ({
    repuestos: parts.length > 0,
    turno: appointments.length > 0,
    ingreso: intakes.length > 0,
    egreso: outcomes.length > 0,
    historial: false,
  }), [parts.length, appointments.length, intakes.length, outcomes.length]);

  const repairPhotoRef = useRef(null);

  return (
    <div className="mt-5 space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          ['repuestos', isThirdPartyWorkshop ? 'Gestión de pedidos' : 'Repuestos', PackagePlus],
          ['turno', 'Turno', CalendarPlus2],
          ['ingreso', 'Ingreso', CarFront],
          ['egreso', 'Egreso', Flag],
          ['historial', 'Historial de Movimiento', Clock],
        ].map(([key, label, Icon]) => {
          const avail = subTabAvailability[key];
          const isLocked = !avail?.enabled;
          const isActive = subTab === key;
          const isCompleted = subTabCompleted[key];
          const badge = subTabBadges[key];
          return (
            <button key={key} type="button" onClick={() => !isLocked && setSubTab(key)} disabled={isLocked}
              title={isLocked ? avail.reason : label}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium transition border ${
                isLocked
                  ? 'border-transparent bg-background/40 text-muted-foreground/40 cursor-not-allowed'
                  : isCompleted
                    ? 'border-primary bg-primary text-primary-foreground'
                    : isActive
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-transparent bg-background/70 text-foreground hover:border-border/60 hover:bg-accent/50'
              }`}>
              <Icon className="h-4 w-4 shrink-0" />
              <span>
                <span className="block leading-tight">{label}</span>
                {isLocked ? (
                  <span className="text-[11px] text-muted-foreground/60">{avail.reason}</span>
                ) : badge ? (
                  <span className={`text-[11px] ${isCompleted ? 'text-primary-foreground/80' : isActive ? 'text-primary/60' : 'text-muted-foreground'}`}>{badge}</span>
                ) : (
                  <span className={`text-[11px] ${isActive ? 'text-primary/60' : 'text-muted-foreground'}`}>Pendiente</span>
                )}
              </span>
              {isLocked ? <Lock className="h-3.5 w-3.5 shrink-0" /> : null}
            </button>
          );
        })}
      </div>

      {subTab === 'repuestos' ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><PackagePlus className="h-5 w-5" /></div>
            <h4 className="text-lg font-semibold">{isThirdPartyWorkshop ? 'Gestión de pedidos' : 'Repuestos'}</h4>
            <p className="mt-1 text-sm text-muted-foreground">Gestioná el pedido, proveedor, disponibilidad, recepción y uso de los repuestos. Los importes y condiciones comerciales se administran en Presupuesto.</p>
            {isThirdPartyWorkshop && !partsProvidedByWorkshop ? <p className="mt-2 text-sm text-muted-foreground">No se requiere gestionar pedidos: los repuestos los provee {thirdPartyQuery.data?.partsProvisionModeCode === 'COMPANIA' ? 'la compañía' : 'el cliente'}.</p> : null}
          </div>
          {supportsNoRepair && canManageExceptionalRepair ? (
            <Button variant={isNoRepair ? 'outline' : 'destructive'} size="sm" onClick={() => setNoRepairDialog(isNoRepair ? 'revert' : 'apply')}>
              {isNoRepair ? 'Volver a automático' : 'No debe repararse'}
            </Button>
          ) : null}
          {supportsUrgentRepair && canManageExceptionalRepair ? <Button variant="outline" size="sm" onClick={() => setUrgentRepairDialog(true)}>Reparado urgente</Button> : null}
          {parts.length ? <Button type="button" variant="outline" size="sm" disabled={preparingLabels} onClick={printAllLabels}><Printer className="mr-1.5 h-4 w-4" />{preparingLabels ? 'Preparando etiquetas…' : 'Imprimir todas'}</Button> : null}
          {editMode && partsProvidedByWorkshop ? (
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" onClick={cancelEdit}>Cancelar</Button>
              <Button size="sm" onClick={saveAllChanges} disabled={saving}>{saving ? 'Guardando...' : 'Guardar cambios'}</Button>
            </div>
          ) : partsProvidedByWorkshop ? (
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm" onClick={enterEditMode}>Editar</Button>
            </div>
          ) : null}
        </div>
        {labelsUrl ? <p role="status" className="mb-3 text-sm">Etiquetas listas. Imprimilas desde el visor o <a className="underline" href={labelsUrl} download={`etiquetas-${caseDetail?.folderCode || caseId}.pdf`}>descargá el PDF</a>.</p> : null}
        {showPurchaseCosts ? (
          <div className="mb-4 rounded-xl border border-border/60 bg-muted/30 p-3 text-sm">
            <p className="font-medium">Total gastado en repuestos: No disponible</p>
            <p className="mt-1 text-muted-foreground">El sistema no informa importes reales de compra. Las cotizaciones y los valores presupuestados no cuentan como gasto.</p>
          </div>
        ) : null}
        {openWarnings.length > 0 ? <section className="mb-4 rounded-2xl border border-amber-400 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-50" aria-labelledby="reconciliation-warnings-heading" role="alert"><h5 id="reconciliation-warnings-heading" className="font-semibold">Requiere resolución manual</h5><p className="mt-1 text-sm">La fuente canónica dejó de ser REEMPLAZAR o fue removida. Estos repuestos tienen actividad y no se modificaron ni eliminaron.</p><div className="mt-3 space-y-2">{openWarnings.map((warning) => <div key={warning.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-background/60 p-3 text-sm"><span><strong>{warning.part.description}</strong>: {warning.reason}</span><Button size="sm" variant="outline" onClick={() => setWarningToResolve(warning)}>Resolver manualmente</Button></div>)}</div></section> : null}
        {displayParts.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">
            Sin repuestos operativos para gestionar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-3 py-3 text-left">Repuesto</th>
                  <th className="px-3 py-3 text-left">Proveedor</th>
                  <th className="px-3 py-3 text-left">Pedido / recibido</th>
                  <th className="px-3 py-3 text-left">Estado operativo</th>
                  <th className="px-3 py-3 text-left">Recepción física</th>
                  <th className="px-3 py-3 text-left">Compra del repuesto</th>
                  {showPurchaseCosts ? <th className="px-3 py-3 text-left">Importe real de compra</th> : null}
                  <th className="px-3 py-3 text-left">Pago</th>
                   {isInsuranceRepair ? <th className="px-3 py-3 text-left">Autorización</th> : null}
                  <th className="px-3 py-3 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {displayParts.map((part) => (
                  <tr key={part._tempId || part.id} className="border-b border-border/40 hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3 font-medium max-w-[200px]">
                      <div className="truncate">{part.description || 'Sin descripción'}{part.accessory ? <span className="ml-2 rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">Trabajo extra</span> : null}</div>
                      <span className="mt-1 block font-mono text-xs font-normal text-muted-foreground">REP-{part.id}</span>
                    </td>
                    <td className="px-3 py-3">
                      {editMode ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => setProviderAssignment({ partId: part._tempId || part.id, providerId: part.providerId || null, finalSupplier: part.finalSupplier || '' })}>
                          {part.finalSupplier || 'Asignar proveedor'}
                        </Button>
                      ) : (
                        <span className="text-sm">{part.finalSupplier || '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 min-w-[190px]">
                      <div className="flex items-center gap-2">
                        {editMode ? (
                          <Input
                            aria-label={`Cantidad pedida ${part.description || part.id}`}
                            className="h-9 w-20 rounded-xl px-2 text-sm"
                            type="number"
                            min="1"
                            value={part.orderedQuantity ?? 1}
                            onChange={(event) => updateDraftField(part._tempId || part.id, 'orderedQuantity', event.target.value)}
                          />
                        ) : (
                          <span className="font-medium">{part.orderedQuantity ?? 1}</span>
                        )}
                        <span className="text-muted-foreground">/ {part.receivedQuantity ?? 0}</span>
                      </div>
                      {(part.receipts ?? []).length > 0 ? (
                        <ul className="mt-2 space-y-1" aria-label={`Historial de recepciones de ${part.description || part.id}`}>
                          {part.receipts.map((receipt) => (
                            <li key={receipt.id} className="flex items-center gap-1 text-xs text-muted-foreground">
                              <span>{receipt.quantity} u. · {receipt.receiptDate || 'Fecha histórica no registrada'}</span>
                              {partsProvidedByWorkshop && !hasRejectedAuthorization(part) ? <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5" aria-label={`Editar recepción ${receipt.receiptDate}`} onClick={() => { setReceiptDialog({ part, receipt }); setReceiptForm(createReceiptForm(receipt)); }}><Pencil className="h-3 w-3" /></Button> : null}
                              {partsProvidedByWorkshop ? <Button type="button" variant="ghost" size="sm" className="h-6 px-1.5 text-destructive hover:text-destructive" aria-label={`Eliminar recepción ${receipt.receiptDate}`} disabled={deleteReceiptMutation.isPending} onClick={() => deleteReceiptMutation.mutate({ partId: part.id, receiptId: receipt.id })}><Trash2 className="h-3 w-3" /></Button> : null}
                            </li>
                          ))}
                        </ul>
                      ) : <p className="mt-2 text-xs text-muted-foreground">Sin recepciones registradas.</p>}
                    </td>
                    <td className="px-3 py-3">
                      {editMode ? (
                        <select className="h-9 w-full min-w-[110px] rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" value={part.statusCode || ''} onChange={(e) => updateDraftField(part._tempId || part.id, 'statusCode', e.target.value)}>
                          <option value="">—</option>
                          {statusCodeOptions.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{statusCodeOptions.find(o => o.value === part.statusCode)?.label || part.statusCode || '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{RECEIPT_STATUS_LABELS[part.receiptStatus] || part.receiptStatus || 'Pendiente de recepción'}</span>
                    </td>
                    <td className="px-3 py-3">
                      {editMode ? (
                        <select aria-label={`Compra de ${part.description || part.id}`} className="h-9 w-full min-w-[155px] rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" value={part.purchasedByCode || ''} onChange={(e) => updateDraftField(part._tempId || part.id, 'purchasedByCode', e.target.value || null)}>
                          <option value="">Sin compra registrada</option>
                          {part.purchasedByCode && !purchasedByCodeOptions.some((option) => option.value === part.purchasedByCode) ? <option value={part.purchasedByCode}>Compra: {part.purchasedByCode}</option> : null}
                          {purchasedByCodeOptions.map((opt) => (<option key={opt.value} value={opt.value}>Compra: {opt.label}</option>))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{part.purchasedByCode ? `Compra: ${purchasedByCodeOptions.find(o => o.value === part.purchasedByCode)?.label || part.purchasedByCode}` : 'Sin compra registrada'}</span>
                      )}
                    </td>
                    {showPurchaseCosts ? <td className="px-3 py-3 text-muted-foreground">Sin importe</td> : null}
                    <td className="px-3 py-3">
                      {editMode ? (
                        <select className="h-9 w-full min-w-[110px] rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" value={part.paymentStatusCode || ''} onChange={(e) => updateDraftField(part._tempId || part.id, 'paymentStatusCode', e.target.value)}>
                          <option value="">—</option>
                          {paymentStatusCodeOptions.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
                        </select>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{paymentStatusCodeOptions.find(o => o.value === part.paymentStatusCode)?.label || part.paymentStatusCode || '—'}</span>
                      )}
                    </td>
                    {isInsuranceRepair ? (
                      <td className="px-3 py-3">
                        {editMode ? (
                          <select
                            aria-label={`Autorización ${part.description || part.id}`}
                            className="h-9 w-full min-w-[130px] rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                            value={part.authorizationCode || ''}
                            onChange={(event) => updateDraftField(part._tempId || part.id, 'authorizationCode', event.target.value)}
                          >
                            <option value="">Pendiente</option>
                            {authorizationCodeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{authorizationCodeOptions.find((option) => option.value === part.authorizationCode)?.label || part.authorizationCode || 'Pendiente'}</span>
                        )}
                      </td>
                    ) : null}
                    <td className="px-3 py-3 text-right">
                      <Button type="button" variant="outline" size="sm" aria-label={`Descargar etiqueta ${part.description || part.id}`} onClick={() => downloadLabel(part)}>
                        <Download className="mr-1.5 h-4 w-4" />Etiqueta
                      </Button>
                      {canDeletePart(part) ? <Button type="button" variant="ghost" size="sm" aria-label={`Eliminar repuesto ${part.description || part.id}`} disabled={saving} onClick={() => { deletePartMutation.reset(); setPartToDelete(part); }}><Trash2 className="h-4 w-4 text-destructive" /></Button> : null}
                       {partsProvidedByWorkshop && !hasRejectedAuthorization(part) ? <Button type="button" variant="outline" size="sm" aria-label={`Agregar recepción ${part.description || part.id}`} onClick={() => { setReceiptDialog({ part, receipt: null }); setReceiptForm(createReceiptForm()); }}>Registrar recepción</Button> : null}
                       {hasRejectedAuthorization(part) ? <span className="block max-w-36 text-xs text-destructive">No se puede registrar recepción: autorización rechazada.</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Dialog open={Boolean(partToDelete)} onClose={() => { if (!deletePartMutation.isPending) setPartToDelete(null); }} title="Eliminar repuesto" description={`Se eliminará ${partToDelete?.description || 'el repuesto manual'} de esta carpeta${partToDelete?.receipts?.length ? ' junto con sus recepciones registradas' : ''}.`}>
          {deletePartMutation.isError ? <p role="alert" className="mb-3 text-sm text-destructive">{deletePartMutation.error.message}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={deletePartMutation.isPending} onClick={() => setPartToDelete(null)}>Cancelar</Button>
            <Button type="button" variant="destructive" disabled={deletePartMutation.isPending} onClick={() => deletePartMutation.mutate(partToDelete.id)}>{deletePartMutation.isPending ? 'Eliminando…' : 'Eliminar repuesto'}</Button>
          </div>
        </Dialog>
        {noRepairDialog ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setNoRepairDialog(null)}>
            <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-haze" onClick={(event) => event.stopPropagation()}>
              <h3 className="text-lg font-semibold">{noRepairDialog === 'revert' ? '¿Volver a seguimiento automático?' : '¿No debe repararse?'}</h3>
              <p className="mt-2 text-sm text-muted-foreground">El motivo queda registrado en el historial de la carpeta.</p>
              <div className="mt-4"><Field label="Motivo"><Textarea value={noRepairReason} rows={3} onChange={(event) => setNoRepairReason(event.target.value)} /></Field></div>
              <div className="mt-5 flex gap-3"><Button variant="outline" className="flex-1" onClick={() => setNoRepairDialog(null)}>Cancelar</Button><Button variant={noRepairDialog === 'revert' ? 'outline' : 'destructive'} className="flex-1" disabled={noRepairMutation.isPending} onClick={() => { if (!noRepairReason.trim()) { toast.error('El motivo es obligatorio.'); return; } noRepairMutation.mutate({ revert: noRepairDialog === 'revert', reason: noRepairReason.trim() }); }}>{noRepairDialog === 'revert' ? 'Volver a automático' : 'Confirmar'}</Button></div>
            </div>
          </div>
        ) : null}
        <Dialog open={urgentRepairDialog} onClose={() => setUrgentRepairDialog(false)} title="¿Marcar reparado urgente?" description="Es una excepción previa a la presentación. El motivo, actor y fecha quedan auditados y la carpeta pasa a prioridad urgente.">
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!urgentRepairReason.trim()) { toast.error('El motivo es obligatorio.'); return; } urgentRepairMutation.mutate(urgentRepairReason.trim()); }}>
            <div className="space-y-1"><Label htmlFor="urgent-repair-reason">Motivo</Label><Textarea id="urgent-repair-reason" data-dialog-initial-focus rows={3} value={urgentRepairReason} onChange={(event) => setUrgentRepairReason(event.target.value)} required /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setUrgentRepairDialog(false)}>Cancelar</Button><Button type="submit" disabled={urgentRepairMutation.isPending}>{urgentRepairMutation.isPending ? 'Registrando...' : 'Confirmar excepción'}</Button></div>
          </form>
        </Dialog>
        <Dialog open={Boolean(warningToResolve)} onClose={() => setWarningToResolve(null)} title="Resolver advertencia manualmente" description="La resolución queda auditada. No se eliminará ni modificará automáticamente el repuesto ni su actividad.">
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!warningResolution.trim()) { toast.error('La resolución es obligatoria.'); return; } resolveWarningMutation.mutate({ partId: warningToResolve.part.id, warningId: warningToResolve.id, resolution: warningResolution.trim() }); }}>
            <p className="text-sm"><strong>{warningToResolve?.part?.description}</strong>: {warningToResolve?.reason}</p>
            <div className="space-y-1"><Label htmlFor="warning-resolution">Resolución</Label><Textarea id="warning-resolution" data-dialog-initial-focus rows={3} value={warningResolution} onChange={(event) => setWarningResolution(event.target.value)} required /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setWarningToResolve(null)}>Cancelar</Button><Button type="submit" disabled={resolveWarningMutation.isPending}>{resolveWarningMutation.isPending ? 'Registrando...' : 'Registrar resolución'}</Button></div>
          </form>
        </Dialog>
        <Dialog open={Boolean(receiptDialog)} onClose={() => { if (!receiptMutation.isPending) setReceiptDialog(null); }} title={receiptDialog?.receipt ? 'Editar recepción' : 'Registrar recepción'} description="La recepción física se registra por fecha y actualiza el saldo recibido del repuesto.">
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const quantity = Number(receiptForm.quantity); if (!Number.isInteger(quantity) || quantity <= 0 || !receiptForm.receiptDate) { toast.error('Ingresá una cantidad positiva y una fecha de recepción.'); return; } receiptMutation.mutate({ partId: receiptDialog.part.id, receiptId: receiptDialog.receipt?.id, payload: { quantity, receiptDate: receiptForm.receiptDate } }); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="receipt-quantity">Cantidad recibida</Label><Input id="receipt-quantity" data-dialog-initial-focus type="number" min="1" step="1" value={receiptForm.quantity} onChange={(event) => setReceiptForm((current) => ({ ...current, quantity: event.target.value }))} required /></div>
              <div className="space-y-1"><Label htmlFor="receipt-date">Fecha de recepción</Label><Input id="receipt-date" type="date" value={receiptForm.receiptDate} onChange={(event) => setReceiptForm((current) => ({ ...current, receiptDate: event.target.value }))} required /></div>
            </div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setReceiptDialog(null)} disabled={receiptMutation.isPending}>Cancelar</Button><Button type="submit" disabled={receiptMutation.isPending}>{receiptMutation.isPending ? 'Guardando...' : 'Guardar recepción'}</Button></div>
          </form>
        </Dialog>
        <Dialog open={Boolean(providerAssignment) && !providerCreateOpen} onClose={() => setProviderAssignment(null)} title="Asignar proveedor" description="Buscá un proveedor existente o ingresá un nombre manual para este repuesto.">
          <div className="space-y-4">
            <ProviderSelector value={providerAssignment?.finalSupplier || ''} providerId={providerAssignment?.providerId || null} onChange={({ providerId, snapshot }) => setProviderAssignment((current) => ({ ...current, providerId, finalSupplier: snapshot || '' }))} />
            <div className="flex justify-end gap-2">
              {session?.authorities?.includes('proveedor.gestionar') ? <Button type="button" variant="outline" onClick={() => setProviderCreateOpen(true)}>Crear global</Button> : null}
              <Button type="button" variant="outline" onClick={() => setProviderAssignment(null)}>Cancelar</Button>
              <Button type="button" onClick={() => { updateDraftField(providerAssignment.partId, 'providerId', providerAssignment.providerId); updateDraftField(providerAssignment.partId, 'finalSupplier', providerAssignment.finalSupplier.trim()); setProviderAssignment(null); }}>Asignar</Button>
            </div>
          </div>
        </Dialog>
        {session?.authorities?.includes('proveedor.gestionar') ? <ProviderCreateDialog open={providerCreateOpen} onClose={() => setProviderCreateOpen(false)} onCreated={(provider) => setProviderAssignment((current) => ({ ...current, providerId: provider.id, finalSupplier: provider.name }))} /> : null}
      </div>
      ) : null}

      {subTab === 'turno' ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><CalendarPlus2 className="h-5 w-5" /></div>
            <h4 className="text-lg font-semibold">Turnos</h4>
            <p className="mt-1 text-sm text-muted-foreground">Agendá y gestioná los turnos de reparación.</p>
          </div>
        </div>
        <div className="mb-5 rounded-2xl border border-dashed border-border/60 bg-background/70 p-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div className="space-y-1"><Label className="text-xs">Fecha</Label><Input className="h-9 rounded-xl text-sm" type="date" value={appointment.appointmentDate} onChange={(e) => setAppointment((c) => ({ ...c, appointmentDate: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Hora</Label><Input className="h-9 rounded-xl text-sm" type="time" value={appointment.appointmentTime} onChange={(e) => setAppointment((c) => ({ ...c, appointmentTime: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Días est.</Label><Input className="h-9 rounded-xl text-sm" type="number" min="0" value={appointment.estimatedDays} onChange={(e) => setAppointment((c) => ({ ...c, estimatedDays: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Salida est.</Label><Input className="h-9 rounded-xl text-sm bg-muted/50 cursor-default" type="date" value={appointment.estimatedExitDate || ''} readOnly /></div>
             <div className="space-y-1"><Label className="text-xs">Notas</Label><Input className="h-9 rounded-xl text-sm" value={appointment.notes} onChange={(e) => setAppointment((c) => ({ ...c, notes: e.target.value }))} placeholder="Opcional" /></div>
             <div className="space-y-1"><Label className="text-xs">Seguimiento</Label><select aria-label="Seguimiento inicial del turno" className="h-9 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" value={appointment.followUpStatusCode} onChange={(e) => setAppointment((c) => ({ ...c, followUpStatusCode: e.target.value }))}><option value="">Sin definir</option>{APPOINTMENT_FOLLOW_UP_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
            <div className="flex items-end"><Button className="w-full" size="sm" onClick={() => appointmentMutation.mutate(false)} disabled={appointmentMutation.isPending}><Save className="mr-1.5 h-4 w-4" />Agendar</Button></div>
          </div>
        </div>
        {appointments.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">Sin turnos agendados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-3 py-3 text-left">Fecha</th>
                  <th className="px-3 py-3 text-left">Hora</th>
                  <th className="px-3 py-3 text-center">Días</th>
                  <th className="px-3 py-3 text-left">Salida est.</th>
                  <th className="px-3 py-3 text-left">Estado operativo</th>
                  <th className="px-3 py-3 text-left">Seguimiento</th>
                  <th className="px-3 py-3 text-left">Notas</th>
                  <th className="px-3 py-3 text-right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((a) => (
                  <tr key={a.id} className="border-b border-border/40 hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3 font-medium">{a.appointmentDate}</td>
                    <td className="px-3 py-3 text-muted-foreground">{a.appointmentTime || '—'}</td>
                    <td className="px-3 py-3 text-center">{a.estimatedDays ?? '—'}</td>
                    <td className="px-3 py-3 text-muted-foreground">{a.estimatedExitDate || '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-full border border-border/60 bg-muted/50 px-2.5 py-0.5 text-xs font-medium">{appointmentStatusOptions.find((opt) => opt.value === a.statusCode)?.label || a.statusCode || '—'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        aria-label={`Seguimiento de confirmación del turno ${a.id}`}
                        className="h-9 w-full min-w-[190px] rounded-xl border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
                        value={a.followUpStatusCode || ''}
                        disabled={isTerminalAppointment(a)}
                        onChange={(e) => updateAppointmentMutation.mutate({ appointmentId: a.id, payload: { appointmentDate: a.appointmentDate, appointmentTime: a.appointmentTime, estimatedDays: a.estimatedDays, estimatedExitDate: a.estimatedExitDate, statusCode: a.statusCode, followUpStatusCode: e.target.value || null, reentry: a.reentry || false, notes: a.notes || null, userId: Number(a.userId) } })}
                      >
                        <option value="">Sin definir</option>
                        {APPOINTMENT_FOLLOW_UP_OPTIONS.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
                      </select>
                      {isTerminalAppointment(a) ? <p className="mt-1 text-xs text-muted-foreground">No aplica a turnos {a.statusCode.toLowerCase()}s.</p> : null}
                    </td>
                    <td className="px-3 py-3 text-xs text-muted-foreground max-w-[180px] truncate">{a.notes || '—'}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="flex justify-end gap-1">
                      {a.followUpStatusCode === 'REPROGRAMAR' && !isTerminalAppointment(a) ? <Button size="sm" variant="outline" onClick={() => { setAppointmentToReschedule(a); setRescheduleForm({ appointmentDate: a.appointmentDate, appointmentTime: a.appointmentTime || '09:00', estimatedDays: a.estimatedDays?.toString() || '', notes: a.notes || '' }); }}>Reprogramar fecha</Button> : null}
                      {!a.reentry ? <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setAppointmentToDelete(a)} title="Eliminar turno">
                        <Trash2 className="h-4 w-4" /><span className="sr-only">Eliminar turno</span>
                      </Button> : <span className="text-xs text-muted-foreground">Reingreso automático</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      ) : null}

      {subTab === 'ingreso' ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><CarFront className="h-5 w-5" /></div>
            <h4 className="text-lg font-semibold">Ingreso</h4>
            <p className="mt-1 text-sm text-muted-foreground">Seleccioná un turno para registrar el ingreso del vehículo.</p>
          </div>
        </div>
        {appointments.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">Sin turnos agendados. Creá uno en la solapa Turno.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-3 py-3 text-left">Fecha</th>
                  <th className="px-3 py-3 text-left">Hora</th>
                   <th className="px-3 py-3 text-center">Días</th>
                   <th className="px-3 py-3 text-left">Salida est.</th>
                   <th className="px-3 py-3 text-center">Km</th>
                   <th className="px-3 py-3 text-left">Observaciones</th>
                   <th className="px-3 py-3 text-left">Estado</th>
                  <th className="px-3 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody>
                 {appointments.map((a) => {
                   const alreadyIngested = hasIntakeFor(a.id);
                   const intake = intakeForAppointment(a.id);
                   const hasObservation = Boolean(intake?.observationDetail?.trim());
                   const isCanceled = a.statusCode === 'CANCELADO';
                  return (
                    <tr key={a.id} className={`border-b border-border/40 transition-colors ${isCanceled ? 'opacity-50 hover:bg-muted/20' : 'hover:bg-muted/30'}`}>
                      <td className="px-3 py-3 font-medium">{a.appointmentDate}</td>
                      <td className="px-3 py-3 text-muted-foreground">{a.appointmentTime || '—'}</td>
                       <td className="px-3 py-3 text-center">{a.estimatedDays ?? '—'}</td>
                       <td className="px-3 py-3 text-muted-foreground">{a.estimatedExitDate || '—'}</td>
                       <td className="px-3 py-3 text-center">{intake?.mileage ?? '—'}</td>
                       <td className="px-3 py-3">{hasObservation ? <p className="max-w-xs whitespace-pre-wrap text-xs text-muted-foreground">{intake.observationDetail}</p> : <span className="text-muted-foreground text-xs">—</span>}</td>
                       <td className="px-3 py-3"><span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${isCanceled ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-400' : 'border-border/60 bg-muted/50'}`}>{appointmentStatusOptions.find(o => o.value === a.statusCode)?.label || a.statusCode || '—'}</span></td>
                      <td className="px-3 py-3 text-right">
                        {isCanceled ? (
                          <span className="text-xs text-red-500 dark:text-red-400 font-medium">Cancelado</span>
                        ) : alreadyIngested ? (
                          <Button size="sm" variant="outline" onClick={() => {
                             setIntakeModal({ appointment: a, intake });
                            setIntakeForm(createIntakeState(intake, caseDetail.principalVehicleId));
                          }}>Modificar</Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => { setIntakeModal({ appointment: a, intake: null }); setIntakeForm({ intakeAt: new Date().toISOString().slice(0, 16), mileage: '0', observationDetail: '' }); }}>Ingresar</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {intakeModal ? (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 backdrop-blur-sm py-10" onClick={() => setIntakeModal(null)}>
            <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-haze my-auto" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-semibold">{intakeModal.intake ? 'Modificar ingreso' : 'Registrar ingreso'}</h3>
              <p className="mt-1 text-sm text-muted-foreground">Turno del {intakeModal.appointment.appointmentDate} — {intakeModal.appointment.appointmentTime || ''}</p>
              <div className="mt-5 max-h-[60vh] overflow-y-auto space-y-4 pr-1">
                <Field label="Fecha y hora"><Input type="datetime-local" value={intakeForm.intakeAt} onChange={(e) => setIntakeForm((f) => ({ ...f, intakeAt: e.target.value }))} /></Field>
                <Field label="Salida estimada"><Input type="date" value={addBusinessDays(intakeForm.intakeAt?.slice(0, 10), Number(intakeModal.appointment.estimatedDays) || 0)} readOnly className="bg-muted/50 cursor-default" /></Field>
                <Field label="Kilometraje"><Input type="number" min="0" value={intakeForm.mileage} onChange={(e) => setIntakeForm((f) => ({ ...f, mileage: e.target.value }))} /></Field>
                <Field label="Observaciones"><Textarea rows={3} value={intakeForm.observationDetail} onChange={(e) => setIntakeForm((f) => ({ ...f, observationDetail: e.target.value }))} /></Field>
              </div>
              <div className="mt-5 flex gap-3"><Button variant="outline" className="flex-1" onClick={() => setIntakeModal(null)}>Cancelar</Button><Button className="flex-1" onClick={() => intakeMutation.mutate({ intakeId: intakeModal.intake?.id, appointmentId: intakeModal.appointment.id, intakeAt: intakeForm.intakeAt, mileage: intakeForm.mileage, estimatedExitDate: addBusinessDays(intakeForm.intakeAt?.slice(0, 10), Number(intakeModal.appointment.estimatedDays) || 0), observationDetail: intakeForm.observationDetail })} disabled={intakeMutation.isPending}><Save className="mr-1.5 h-4 w-4" />Guardar</Button></div>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}

      {subTab === 'egreso' ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Flag className="h-5 w-5" /></div>
            <h4 className="text-lg font-semibold">Egreso</h4>
            <p className="mt-1 text-sm text-muted-foreground">Seleccioná un ingreso para registrar la salida del vehículo.</p>
          </div>
        </div>
        {intakes.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">Sin ingresos registrados. Registrá uno en la solapa Ingreso.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="px-3 py-3 text-left">Fecha ingreso</th>
                  <th className="px-3 py-3 text-left">Salida est.</th>
                  <th className="px-3 py-3 text-left">Salida efectiva</th>
                  <th className="px-3 py-3 text-center">Km</th>
                  <th className="px-3 py-3 text-left">Observaciones</th>
                  <th className="px-3 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody>
                {intakes.map((i) => {
                   const outcome = outcomes.find((item) => item.intakeId === i.id);
                   const intakeAppointment = appointmentById[i.appointmentId];
                   const hasObservation = Boolean(i.observationDetail?.trim());
                   const isCanceled = intakeAppointment?.statusCode === 'CANCELADO';
                  return (
                    <tr key={i.id} className={`border-b border-border/40 transition-colors ${isCanceled ? 'opacity-50 hover:bg-muted/20' : 'hover:bg-muted/30'}`}>
                      <td className="px-3 py-3 font-medium">{i.intakeAt?.slice(0, 16).replace('T', ' ')}</td>
                      <td className="px-3 py-3 text-muted-foreground">{i.estimatedExitDate || '-'}</td>
                      <td className="px-3 py-3">{outcomesQuery.isPending ? 'Cargando…' : outcomesQuery.isError ? 'No se pudo consultar' : formatVehicleOutcome(outcome?.outcomeAt)}</td>
                      <td className="px-3 py-3 text-center">{i.mileage ?? '—'}</td>
                       <td className="px-3 py-3">{hasObservation ? <p className="max-w-xs whitespace-pre-wrap text-xs text-muted-foreground">{i.observationDetail}</p> : <span className="text-muted-foreground text-xs">—</span>}</td>
                      <td className="px-3 py-3 text-right">
                        {isCanceled ? (
                          <span className="text-xs text-red-500 dark:text-red-400 font-medium">Cancelado</span>
                        ) : outcome ? (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Egresado</span>
                        ) : (
                          <Button size="sm" variant="outline" disabled={!outcomesQuery.isSuccess} onClick={() => { setEgresoModal(i); setEgresoForm({ outcomeAt: new Date().toISOString().slice(0, 16), definitive: 'SI', shouldReenter: 'NO', expectedReentryDate: '', estimatedReentryDays: '0', reentryStatusCode: '', repairedPhotosUploaded: 'NO', notes: '' }); setOutcomeFiles([]); setPendingOutcome(null); pendingOutcomeIdRef.current = null; pendingOutcomeRef.current = null; outcomeFileUpload.clear(); }}>Egresar</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {egresoModal ? (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 backdrop-blur-sm py-10" onClick={() => setEgresoModal(null)}>
            <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-haze my-auto" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-semibold">Registrar egreso</h3>
              <p className="mt-1 text-sm text-muted-foreground">Ingreso del {egresoModal.intakeAt?.slice(0, 16).replace('T', ' ')}</p>
              <div className="mt-5 max-h-[60vh] overflow-y-auto space-y-4 pr-1">
                <Field label="Fecha y hora"><Input type="datetime-local" value={egresoForm.outcomeAt} onChange={(e) => setEgresoForm((f) => ({ ...f, outcomeAt: e.target.value }))} /></Field>
                <Field label="Definitivo"><Select value={egresoForm.definitive} onChange={(e) => setEgresoForm((f) => ({ ...f, definitive: e.target.value }))} options={[{ value: 'NO', label: 'No' }, { value: 'SI', label: 'Sí' }]} /></Field>
                <Field label="Debe reingresar"><Select value={egresoForm.shouldReenter} onChange={(e) => setEgresoForm((f) => ({ ...f, shouldReenter: e.target.value }))} options={[{ value: 'NO', label: 'No' }, { value: 'SI', label: 'Sí' }]} /></Field>
                {egresoForm.shouldReenter === 'SI' ? (<><Field label="Fecha reingreso"><Input type="date" value={egresoForm.expectedReentryDate} onChange={(e) => setEgresoForm((f) => ({ ...f, expectedReentryDate: e.target.value }))} /></Field><Field label="Días reingreso"><Input type="number" min="0" value={egresoForm.estimatedReentryDays} onChange={(e) => setEgresoForm((f) => ({ ...f, estimatedReentryDays: e.target.value }))} /></Field><Field label="Estado reingreso"><Select value={egresoForm.reentryStatusCode} onChange={(e) => setEgresoForm((f) => ({ ...f, reentryStatusCode: e.target.value }))} options={reentryStatusOptions.length > 0 ? reentryStatusOptions : [{ value: '', label: 'Sin definir' }]} /></Field></>) : null}
                <div className="space-y-1.5"><Label>Fotos o videos de reparado</Label><input ref={repairPhotoRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { setOutcomeFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} /><Button variant="outline" size="sm" onClick={() => repairPhotoRef.current?.click()} disabled={outcomeFileUpload.isUploading || Boolean(pendingOutcome)}><ImagePlus className="mr-1.5 h-4 w-4" />Seleccionar archivos</Button>{outcomeFiles.length > 0 ? <p className="text-xs text-muted-foreground">{outcomeFiles.length} archivo(s) se subirán al guardar el egreso.</p> : null}<BatchFileUploadStatus upload={outcomeFileUpload} noun="fotos" /></div>
                <Field label="Notas"><Textarea rows={3} value={egresoForm.notes} onChange={(e) => setEgresoForm((f) => ({ ...f, notes: e.target.value }))} /></Field>
              </div>
              <div className="mt-5 flex gap-3"><Button variant="outline" className="flex-1" onClick={() => { setEgresoModal(null); setOutcomeFiles([]); }} disabled={outcomeFileUpload.isUploading}>Cancelar</Button><Button className="flex-1" onClick={() => outcomeMutation.mutate({ intakeId: egresoModal.id, outcomeAt: egresoForm.outcomeAt, definitive: egresoForm.definitive, shouldReenter: egresoForm.shouldReenter, expectedReentryDate: egresoForm.expectedReentryDate, estimatedReentryDays: egresoForm.estimatedReentryDays, reentryStatusCode: egresoForm.reentryStatusCode, repairedPhotosUploaded: egresoForm.repairedPhotosUploaded, notes: egresoForm.notes })} disabled={outcomeMutation.isPending || outcomeFileUpload.isUploading || Boolean(pendingOutcome)}><Save className="mr-1.5 h-4 w-4" />{outcomeFileUpload.isUploading ? 'Subiendo fotos…' : pendingOutcome ? 'Reintentá las fotos fallidas' : 'Guardar'}</Button></div>
            </div>
          </div>
        ) : null}
        <DocumentsSection caseId={caseId} moduleCode="EGRESO_DEFINITIVO" includeHistorical={false} showCompleteAction={false} title="Documentación del egreso definitivo" bulkPhotosOnly />
      </div>
      ) : null}

      {subTab === 'historial' ? (
        <div className="rounded-3xl border border-border/70 bg-card p-5">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Clock className="h-5 w-5" /></div>
          <h4 className="text-lg font-semibold">Historial de Movimiento</h4>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">Registro cronológico de turnos, ingresos y egresos.</p>
          <div className="grid gap-4 xl:grid-cols-4">
            <HistoryCard title="Historial de turnos" items={appointmentsQuery.data ?? []} renderItem={(item) => `${item.appointmentDate} ${item.appointmentTime || ''} → ${item.estimatedExitDate || '—'} (${item.estimatedDays || 0}d) — ${appointmentStatusOptions.find((option) => option.value === item.statusCode)?.label || item.statusCode || 'SIN ESTADO'} / ${APPOINTMENT_FOLLOW_UP_OPTIONS.find((option) => option.value === item.followUpStatusCode)?.label || 'Sin definir'}`} />
            <HistoryCard title="Turnos eliminados" items={deletedAppointments} renderItem={(item) => appointmentAuditSummary(item.beforeJson)} />
            <HistoryCard title="Historial de ingresos" items={intakesQuery.data ?? []} renderItem={(item) => `${item.intakeAt} → salida est. ${item.estimatedExitDate || '—'} — km ${item.mileage ?? 0}`} />
            <HistoryCard title="Historial de egresos" items={outcomesQuery.data ?? []} renderItem={(item) => `${item.outcomeAt} - ${item.definitive ? 'Definitivo' : 'Parcial'}${item.shouldReenter ? ' / Reingresa' : ''}`} />
          </div>
        </div>
      ) : null}
      <Dialog open={Boolean(schedulingConfirmation)} onClose={() => setSchedulingConfirmation(null)} title="Confirmar agenda del turno" description={[
        schedulingConfirmation?.missingAgreement ? 'No hay un acuerdo registrado con la compañía.' : null,
        schedulingConfirmation?.pendingParts ? 'Hay repuestos pendientes de recibir.' : null,
        'Podés agendar igualmente; la confirmación quedará registrada en el historial de la carpeta.',
      ].filter(Boolean).join(' ')}>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setSchedulingConfirmation(null)}>Cancelar</Button>
          <Button type="button" disabled={appointmentMutation.isPending} onClick={() => { const confirmation = schedulingConfirmation; setSchedulingConfirmation(null); appointmentMutation.mutate({ overridePendingParts: confirmation?.pendingParts, overrideMissingAgreement: confirmation?.missingAgreement }); }}>
            {appointmentMutation.isPending ? 'Agendando...' : 'Confirmar y agendar'}
          </Button>
        </div>
      </Dialog>
      <Dialog open={Boolean(appointmentToDelete)} onClose={() => setAppointmentToDelete(null)} title="¿Eliminar turno?" description="El turno se eliminará para que puedas agendar una nueva fecha. No se pueden eliminar turnos con un ingreso registrado.">
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setAppointmentToDelete(null)}>Cancelar</Button>
          <Button type="button" variant="destructive" disabled={deleteAppointmentMutation.isPending} onClick={() => deleteAppointmentMutation.mutate(appointmentToDelete.id)}>
            {deleteAppointmentMutation.isPending ? 'Eliminando...' : 'Eliminar turno'}
          </Button>
        </div>
      </Dialog>
      <Dialog open={Boolean(appointmentToReschedule)} onClose={() => setAppointmentToReschedule(null)} title="Reprogramar turno" description="Al guardar la nueva fecha, el estado operativo quedará como Reprogramado y el seguimiento volverá a Sin definir.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="reschedule-date">Nueva fecha</Label><Input id="reschedule-date" type="date" value={rescheduleForm.appointmentDate} onChange={(event) => setRescheduleForm((current) => ({ ...current, appointmentDate: event.target.value }))} /></div>
            <div className="space-y-1"><Label htmlFor="reschedule-time">Nueva hora</Label><Input id="reschedule-time" type="time" value={rescheduleForm.appointmentTime} onChange={(event) => setRescheduleForm((current) => ({ ...current, appointmentTime: event.target.value }))} /></div>
            <div className="space-y-1"><Label htmlFor="reschedule-days">Días estimados</Label><Input id="reschedule-days" type="number" min="1" value={rescheduleForm.estimatedDays} onChange={(event) => setRescheduleForm((current) => ({ ...current, estimatedDays: event.target.value }))} /></div>
            <div className="space-y-1"><Label>Salida estimada</Label><Input type="date" readOnly className="bg-muted/50 cursor-default" value={addBusinessDays(rescheduleForm.appointmentDate, Number(rescheduleForm.estimatedDays) || 0)} /></div>
          </div>
          <div className="space-y-1"><Label htmlFor="reschedule-notes">Notas</Label><Textarea id="reschedule-notes" rows={3} value={rescheduleForm.notes} onChange={(event) => setRescheduleForm((current) => ({ ...current, notes: event.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setAppointmentToReschedule(null)}>Cancelar</Button><Button type="button" disabled={updateAppointmentMutation.isPending} onClick={() => { if (!rescheduleForm.appointmentDate || !rescheduleForm.appointmentTime || Number(rescheduleForm.estimatedDays) <= 0) { toast.error('Ingresá la nueva fecha, hora y días estimados.'); return; } updateAppointmentMutation.mutate({ appointmentId: appointmentToReschedule.id, payload: { appointmentDate: rescheduleForm.appointmentDate, appointmentTime: rescheduleForm.appointmentTime, estimatedDays: Number(rescheduleForm.estimatedDays), estimatedExitDate: addBusinessDays(rescheduleForm.appointmentDate, Number(rescheduleForm.estimatedDays)), statusCode: appointmentToReschedule.statusCode, followUpStatusCode: appointmentToReschedule.followUpStatusCode, reentry: appointmentToReschedule.reentry || false, notes: rescheduleForm.notes || null, userId: Number(appointmentToReschedule.userId) } }); setAppointmentToReschedule(null); }}>Guardar reprogramación</Button></div>
        </div>
      </Dialog>
    </div>
  );
};

const EditorCard = ({ icon, title, subtitle, action, children }) => (
  <div className="rounded-3xl border border-border/70 bg-card p-5">
    <div className="mb-4 flex items-start justify-between gap-3">
      <div><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</div><h4 className="text-lg font-semibold">{title}</h4><p className="mt-1 text-sm text-muted-foreground">{subtitle}</p></div>
      <div>{action}</div>
    </div>
    <div className="space-y-4">{children}</div>
  </div>
);

const Field = ({ label, children }) => (<div className="space-y-2"><Label>{label}</Label>{children}</div>);

const Select = ({ options, ...props }) => (
  <select className="flex h-12 w-full rounded-2xl border border-input bg-background px-4 py-3 text-sm shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" {...props}>
    {options.map((option) => (<option key={option.value} value={option.value}>{option.label}</option>))}
  </select>
);

const HistoryCard = ({ title, items, renderItem }) => (
  <div className="rounded-3xl border border-border/70 bg-card p-5">
    <h5 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</h5>
    <div className="mt-4 space-y-2 text-sm">
      {items.length === 0 ? <p className="text-muted-foreground">Sin registros.</p> : items.map((item) => (<div key={item.id} className="rounded-2xl border border-border/60 bg-background/70 px-4 py-3">{renderItem(item)}</div>))}
    </div>
  </div>
);

const appointmentAuditSummary = (beforeJson) => {
  try {
    const appointment = JSON.parse(beforeJson || '{}');
    return `${appointment.appointmentDate || 'Sin fecha'} ${appointment.appointmentTime || ''}`.trim();
  } catch {
    return 'Datos del turno no disponibles';
  }
};
