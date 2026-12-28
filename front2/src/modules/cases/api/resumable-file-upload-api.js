import { requestJson } from '@/shared/api/http-client';

export const FILE_UPLOAD_CHUNK_SIZE = 5 * 1024 * 1024;
export const MAX_RESUMABLE_UPLOAD_SIZE = 512 * 1024 * 1024;
export const RESUMABLE_UPLOAD_STORAGE_KEY = 'taller-zapata.resumable-document-uploads.v2';
const MAX_ATTEMPTS = 3;
const MAX_STORED_FILE_NAME_LENGTH = 255;

const storedFileName = (name) => {
  if (name.length <= MAX_STORED_FILE_NAME_LENGTH) return name;
  const extension = name.match(/\.[a-z0-9]{1,20}$/i)?.[0] ?? '';
  const stem = name.slice(0, MAX_STORED_FILE_NAME_LENGTH - extension.length - 1)
    .replace(/[\uD800-\uDBFF]$/, '');
  return `${stem}…${extension}`;
};

const uploadMimeType = (file) => {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  if (/\.jpe?g$/i.test(file.name)) return 'image/jpeg';
  if (/\.pdf$/i.test(file.name)) return 'application/pdf';
  return 'application/octet-stream';
};

const atStage = async (stage, action) => {
  try {
    return await action();
  } catch (cause) {
    const status = cause?.httpStatus;
    const details = Array.isArray(cause?.payload?.details) ? cause.payload.details.join('; ') : '';
    const reason = status >= 500
      ? `El servidor no pudo completar la operación (HTTP ${status}).`
      : status === 413
        ? 'El servidor rechazó el tamaño de la solicitud (HTTP 413).'
        : cause instanceof TypeError && !status
          ? 'No se pudo conectar con el servidor.'
          : [cause?.message, details].filter(Boolean).join(' — ') || 'No se pudo completar la operación.';
    throw new Error(`${stage}: ${reason}${cause?.traceId ? ` Referencia: ${cause.traceId}.` : ''}`, { cause });
  }
};

const uploadChunk = async (uploadId, index, chunk) => {
  const form = new FormData();
  form.append('file', chunk, 'chunk.bin');
  let lastError;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      return await requestJson(`/document-uploads/${uploadId}/chunks/${index}`, { method: 'POST', body: form });
    } catch (error) {
      lastError = error;
      try {
        if ((await requestJson(`/document-uploads/${uploadId}`)).nextChunk > index) return null;
      } catch { /* Preserve the original upload error. */ }
    }
  }
  throw lastError;
};

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const readUploadMappings = () => {
  const localStorage = storage();
  if (!localStorage) return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(RESUMABLE_UPLOAD_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' && parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {};
  } catch {
    localStorage.removeItem(RESUMABLE_UPLOAD_STORAGE_KEY);
    return {};
  }
};

const writeUploadMappings = (sessions) => {
  const localStorage = storage();
  if (!localStorage) return;
  try {
    if (Object.keys(sessions).length === 0) localStorage.removeItem(RESUMABLE_UPLOAD_STORAGE_KEY);
    else localStorage.setItem(RESUMABLE_UPLOAD_STORAGE_KEY, JSON.stringify({ sessions }));
  } catch {
    // Uploads continue when storage is unavailable or full; only cross-reload recovery is lost.
  }
};

const removeUploadMapping = (fileIdentity) => {
  const sessions = readUploadMappings();
  delete sessions[fileIdentity];
  writeUploadMappings(sessions);
};

const saveUploadMapping = (fileIdentity, uploadId, requestFingerprint) => {
  const sessions = readUploadMappings();
  sessions[fileIdentity] = { uploadId, requestFingerprint };
  writeUploadMappings(sessions);
};

const hasValidSessionShape = (session, chunkCount) => (
  session
  && typeof session.uploadId === 'string'
  && Number.isInteger(session.nextChunk)
  && session.nextChunk >= 0
  && session.nextChunk <= chunkCount
  && session.chunkCount === chunkCount
);

const isExpired = (expiresAt) => !expiresAt || Number.isNaN(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now();

export const uploadFileResumably = async ({ file, metadata, relation }) => {
  if (file.size > MAX_RESUMABLE_UPLOAD_SIZE) {
    throw new Error('El archivo supera el límite de 512 MB permitido para adjuntos.');
  }
  if (file.size === 0) throw new Error('El archivo está vacío.');
  const chunkCount = Math.ceil(file.size / FILE_UPLOAD_CHUNK_SIZE);
  const createRequest = {
    ...metadata,
    caseId: metadata.caseId == null ? null : Number(metadata.caseId),
    categoryId: Number(metadata.categoryId),
    fileName: storedFileName(file.name),
    mimeType: uploadMimeType(file),
    sizeBytes: file.size,
    chunkCount,
    relation: relation ?? null,
  };
  const fileIdentity = JSON.stringify({ name: file.name, type: file.type || 'application/octet-stream', size: file.size, lastModified: file.lastModified, webkitRelativePath: file.webkitRelativePath || '' });
  const requestFingerprint = JSON.stringify({ createRequest, relation: relation ?? null });
  const mapping = readUploadMappings()[fileIdentity];
  let session;
  let completedDocument;

  // Reuse sessions saved before MIME normalization too: a prior finalization may
  // have succeeded even though the browser did not receive its response.
  const previousFingerprint = JSON.stringify({
    createRequest: { ...createRequest, fileName: file.name, mimeType: file.type || 'application/octet-stream' },
    relation: relation ?? null,
  });
  if (mapping?.uploadId && [requestFingerprint, previousFingerprint].includes(mapping.requestFingerprint)) {
    await atStage('Recuperación de la carga', async () => {
      let recovered;
      try {
        recovered = await requestJson(`/document-uploads/${mapping.uploadId}`);
      } catch (error) {
        if (error?.httpStatus !== 404) throw error;
        removeUploadMapping(fileIdentity);
        return;
      }
      if (recovered?.status === 'ACTIVA' && !isExpired(recovered.expiresAt) && hasValidSessionShape(recovered, chunkCount)) {
        session = recovered;
      } else if (recovered?.status === 'COMPLETADA' && recovered.documentId != null) {
        completedDocument = await requestJson(`/documents/${recovered.documentId}`);
        if (!completedDocument?.id) throw new Error('El servidor no devolvió el documento ya guardado.');
      } else if (recovered?.status === 'ACTIVA' && isExpired(recovered.expiresAt)) {
        removeUploadMapping(fileIdentity);
      } else {
        throw new Error('El servidor devolvió un estado de carga inesperado.');
      }
    });
  } else if (mapping) {
    removeUploadMapping(fileIdentity);
  }

  if (completedDocument) {
    removeUploadMapping(fileIdentity);
    return completedDocument;
  }

  if (!session) {
    session = await atStage('Inicio', async () => {
      const created = await requestJson('/document-uploads', { method: 'POST', body: JSON.stringify(createRequest) });
      if (!hasValidSessionShape(created, chunkCount)) throw new Error('La sesión de carga recibida es inválida.');
      return created;
    });
    saveUploadMapping(fileIdentity, session.uploadId, requestFingerprint);
  }

  for (let index = session.nextChunk; index < chunkCount; index += 1) {
    await atStage(`Envío de la parte ${index + 1} de ${chunkCount}`, () => uploadChunk(
      session.uploadId, index, file.slice(index * FILE_UPLOAD_CHUNK_SIZE, Math.min(file.size, (index + 1) * FILE_UPLOAD_CHUNK_SIZE)),
    ));
  }
  const document = await atStage(relation ? 'Finalización y vínculo con la carpeta' : 'Finalización', async () => {
    const completed = await requestJson(`/document-uploads/${session.uploadId}/complete`, { method: 'POST' });
    if (!completed?.id) throw new Error('El servidor no devolvió el documento guardado.');
    return completed;
  });
  removeUploadMapping(fileIdentity);
  return document;
};
