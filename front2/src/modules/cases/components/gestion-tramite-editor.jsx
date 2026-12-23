import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import { TramiteSummarySection } from '@/modules/cases/components/tramite-summary-section';
import { InsuranceDataSection } from '@/modules/cases/components/insurance-data-section';
import { ClaimDataSection } from '@/modules/cases/components/claim-data-section';
import { DeductibleSection } from '@/modules/cases/components/deductible-section';
import { DocumentsSection } from '@/modules/cases/components/documents-section';
import { ProcedureSection } from '@/modules/cases/components/procedure-section';
import { CleasGestionTramiteEditor } from '@/modules/cases/components/cleas/cleas-gestion-tramite-editor';
import { ThirdPartyWorkshopEditor } from '@/modules/cases/components/third-party-workshop-editor';
import { readStoredAuth } from '@/shared/auth/session-storage';

export const GestionTramiteEditor = ({ caseId, caseDetail, budget, nroCleas, setNroCleas, cleasInsurance, onCleasInsuranceChange, cleasAgreedAmount, setCleasAgreedAmount, cleasFranchiseDistribution, onCleasFranchiseDistributionChange, cleasOver, cleasOpinion, onCleasOverChange, onCleasOpinionChange, cleasClosedAt, onRequestCleasClosure, onSaved }) => {
  const caseTypeCode = caseDetail?.caseTypeCode;
  const isGranizo = caseTypeCode === 'GRANIZO';

  if (caseTypeCode === 'CLEAS') {
    return <CleasGestionTramiteEditor caseId={caseId} caseDetail={caseDetail} nroCleas={nroCleas} setNroCleas={setNroCleas} insurance={cleasInsurance} onInsuranceChange={onCleasInsuranceChange} cleasAgreedAmount={cleasAgreedAmount} setCleasAgreedAmount={setCleasAgreedAmount} cleasFranchiseDistribution={cleasFranchiseDistribution} onCleasFranchiseDistributionChange={onCleasFranchiseDistributionChange} cleasOver={cleasOver} opinion={cleasOpinion} onCleasOverChange={onCleasOverChange} onOpinionChange={onCleasOpinionChange} cleasClosedAt={cleasClosedAt} onRequestClosure={onRequestCleasClosure} />;
  }

  if (['RECLAMO_TERCEROS', 'RECLAMO_TERCEROS_ABOGADO'].includes(caseTypeCode)) {
    return <ThirdPartyWorkshopEditor caseId={caseId} caseDetail={caseDetail} budget={budget} lawyerManaged={caseTypeCode === 'RECLAMO_TERCEROS_ABOGADO'} />;
  }

  const generatePdf = async () => {
    try {
      const auth = readStoredAuth();
      const resp = await fetch(`/api/v1/cases/${caseId}/tramite/pdf`, {
        headers: { 'X-User-Id': auth?.userId ?? '1' },
      });
      if (!resp.ok) throw new Error('Error al generar PDF');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tramite-${caseId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('PDF generado.');
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="mt-5 space-y-5 pb-20">
      {/* 1. Datos generales del trámite */}
       <TramiteSummarySection caseId={caseId} caseTypeCode={caseTypeCode} />

      {/* 2. Datos del seguro */}
      <InsuranceDataSection caseId={caseId} caseDetail={caseDetail} />

       {/* GRANIZO only needs the backend-owned incident date and prescription. */}
       {!isGranizo ? <ClaimDataSection caseId={caseId} /> : null}

      {/* 4. Franquicia (no aplica para GRANIZO) */}
       {!isGranizo ? (
        <DeductibleSection caseId={caseId} caseDetail={caseDetail} />
      ) : null}

       {/* 5. Adjuntos: los históricos de OPERACION se preservan junto con los nuevos tipos. */}
        <DocumentsSection caseId={caseId} moduleCode="GESTION_TRAMITE" includeHistorical title="Fotos" fileGroup="photos" showCompleteAction={false} />
        <DocumentsSection caseId={caseId} moduleCode="GESTION_TRAMITE" includeHistorical title="Documentos" fileGroup="documents" />

      {/* 6. Tramitación */}
      <ProcedureSection caseId={caseId} budget={budget} />

      {/* Floating PDF button */}
      <button onClick={generatePdf}
        className="fixed bottom-6 right-6 z-50 inline-flex items-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition hover:bg-primary/90 active:scale-95">
        <FileText className="h-4 w-4" />
        Generar PDF
      </button>
    </div>
  );
};
