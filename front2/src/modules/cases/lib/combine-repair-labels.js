import { PDFDocument, PrintScaling } from 'pdf-lib';

export const combineRepairLabels = async (parts, getLabel) => {
  const combined = await PDFDocument.create();
  combined.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  for (const part of parts) {
    try {
      const blob = await getLabel(part.id);
      const label = await PDFDocument.load(await blob.arrayBuffer());
      for (const page of await combined.copyPages(label, label.getPageIndices())) {
        combined.addPage(page);
      }
    } catch (cause) {
      throw new Error(`No pude preparar la etiqueta de ${part.description || `REP-${part.id}`}. No se generó un PDF incompleto.`, { cause });
    }
  }
  return new Blob([await combined.save()], { type: 'application/pdf' });
};
