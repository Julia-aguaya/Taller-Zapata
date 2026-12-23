import { useEffect, useState } from 'react';
import { Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';

const canPreview = (mimeType = '') => mimeType.startsWith('image/') || mimeType === 'application/pdf' || mimeType.startsWith('video/') || mimeType.startsWith('audio/');

export const DocumentPreviewDialog = ({ documents = [], initialDocument, fetchBlob, onDownload, onClose }) => {
  const [index, setIndex] = useState(() => Math.max(0, documents.findIndex((document) => document.documentId === initialDocument?.documentId)));
  const [url, setUrl] = useState(null);
  const [mimeType, setMimeType] = useState('');
  const current = initialDocument ? documents[index] ?? null : null;

  useEffect(() => {
    setIndex(Math.max(0, documents.findIndex((document) => document.documentId === initialDocument?.documentId)));
  }, [documents, initialDocument]);

  useEffect(() => {
    let active = true;
    let objectUrl = null;
    if (!current) return undefined;
    fetchBlob(current).then((blob) => {
      if (!blob || !active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      setMimeType(blob.type || current.mimeType || '');
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [current]);

  if (!current) return null;
  const previewable = canPreview(mimeType || current.mimeType);
  const previous = () => setIndex((value) => Math.max(0, value - 1));
  const next = () => setIndex((value) => Math.min(documents.length - 1, value + 1));

  return (
    <Dialog open={Boolean(initialDocument)} onClose={onClose} title={current.fileName || 'Adjunto'}>
      <div className="space-y-4">
        {previewable && url ? (
          <div className="flex max-h-[65vh] min-h-48 items-center justify-center overflow-auto rounded-xl bg-muted/40 p-2">
            {(mimeType || current.mimeType).startsWith('image/') ? <img src={url} alt={current.fileName || 'Adjunto'} className="max-h-[60vh] max-w-full object-contain" /> : null}
            {(mimeType || current.mimeType) === 'application/pdf' ? <iframe title={current.fileName || 'Documento'} src={url} className="h-[60vh] w-full rounded-lg bg-background" /> : null}
            {(mimeType || current.mimeType).startsWith('video/') ? <video controls src={url} className="max-h-[60vh] max-w-full" /> : null}
            {(mimeType || current.mimeType).startsWith('audio/') ? <audio controls src={url} className="w-full" /> : null}
          </div>
        ) : <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">Este formato no se puede visualizar dentro de la aplicación. Podés descargarlo para abrirlo.</p>}
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={previous} disabled={index === 0}><ChevronLeft className="mr-1 h-4 w-4" />Anterior</Button>
          <span className="text-xs text-muted-foreground">{index + 1} de {documents.length}</span>
          <Button variant="outline" size="sm" onClick={next} disabled={index + 1 >= documents.length}>Siguiente<ChevronRight className="ml-1 h-4 w-4" /></Button>
        </div>
        <Button variant="outline" size="sm" onClick={() => onDownload(current)}><Download className="mr-1 h-4 w-4" />Descargar</Button>
      </div>
    </Dialog>
  );
};
