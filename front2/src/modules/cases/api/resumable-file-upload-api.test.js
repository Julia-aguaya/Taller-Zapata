import { afterEach, describe, expect, it, vi } from 'vitest';
import { FILE_UPLOAD_CHUNK_SIZE, MAX_RESUMABLE_UPLOAD_SIZE, RESUMABLE_UPLOAD_STORAGE_KEY, uploadFileResumably } from './resumable-file-upload-api';

const requestJson = vi.fn();
vi.mock('@/shared/api/http-client', () => ({ requestJson: (...args) => requestJson(...args) }));

describe('uploadFileResumably', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    requestJson.mockReset();
  });

  it('rejects files over the effective 512 MB resumable-upload limit before making a request', async () => {
    await expect(uploadFileResumably({
      file: { name: 'demasiado-grande.pdf', type: 'application/pdf', size: MAX_RESUMABLE_UPLOAD_SIZE + 1 },
      metadata: { categoryId: 4, originCode: 'TALLER' },
    })).rejects.toThrow('supera el límite de 512 MB');

    expect(requestJson).not.toHaveBeenCalled();
  });

  it('uploads when Web Crypto is unavailable', async () => {
    vi.stubGlobal('crypto', undefined);
    requestJson.mockImplementation((path) => path === '/document-uploads'
      ? Promise.resolve({ uploadId: '00000000-0000-4000-8000-000000000000', chunkCount: 1, nextChunk: 0 })
      : path.endsWith('/complete') ? Promise.resolve({ id: 1 }) : Promise.resolve({}));

    await uploadFileResumably({
      file: new File(['logo'], 'logo.png', { type: 'image/png' }),
      metadata: { categoryId: 4, originCode: 'TALLER' },
    });

    expect(requestJson).toHaveBeenCalledWith('/document-uploads', expect.objectContaining({ method: 'POST' }));
  });

  it.each([
    ['', 'JPEG', 'image/jpeg'],
    ['application/octet-stream', 'PDF', 'application/pdf'],
    ['application/pdf', 'JPEG', 'application/pdf'],
  ])('sends usable metadata for %s and a long .%s name', async (type, extension, mimeType) => {
    requestJson.mockImplementation((path) => path === '/document-uploads'
      ? Promise.resolve({ uploadId: 'upload', chunkCount: 1, nextChunk: 0 })
      : path.endsWith('/complete') ? Promise.resolve({ id: 1 }) : Promise.resolve({}));
    const prefix = 'a'.repeat(252 - extension.length);
    const file = new File(['test'], `${prefix}📷${'b'.repeat(10)}.${extension}`, { type });

    await uploadFileResumably({ file, metadata: { categoryId: 4 } });

    const create = JSON.parse(requestJson.mock.calls[0][1].body);
    expect(create.fileName.length).toBeLessThanOrEqual(255);
    expect(create.fileName).toBe(`${prefix}….${extension}`);
    expect(create.mimeType).toBe(mimeType);
    expect(create.sizeBytes).toBe(4);
  });

  it('reports the start-stage validation reason and trace reference', async () => {
    requestJson.mockRejectedValueOnce(Object.assign(new Error('[400] Validation error'), {
      httpStatus: 400, payload: { details: ['documentDate: fecha inválida'] }, traceId: 'test-trace',
    }));

    await expect(uploadFileResumably({ file: new File(['test'], 'foto.jpeg'), metadata: { categoryId: 4 } }))
      .rejects.toThrow('Inicio: [400] Validation error — documentDate: fecha inválida Referencia: test-trace.');
  });

  it('does not create another session when finalization or recovery loses its response', async () => {
    const relation = { caseId: 12, entityType: 'CASO', entityId: 12, moduleCode: 'PRESUPUESTO' };
    const upload = () => uploadFileResumably({
      file: new File(['test'], 'foto.jpeg', { lastModified: 123 }), metadata: { caseId: 12, categoryId: 4 }, relation,
    });
    requestJson
      .mockResolvedValueOnce({ uploadId: 'upload', chunkCount: 1, nextChunk: 0 })
      .mockResolvedValueOnce({ nextChunk: 1 })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(Object.assign(new Error('internal SQL detail'), { httpStatus: 503 }))
      .mockResolvedValueOnce({ status: 'COMPLETADA', documentId: 12 })
      .mockRejectedValueOnce(Object.assign(new Error('document temporarily unavailable'), { httpStatus: 404 }))
      .mockResolvedValueOnce({ status: 'COMPLETADA', documentId: 12 })
      .mockResolvedValueOnce({ id: 12 });

    await expect(upload()).rejects.toThrow('Finalización y vínculo con la carpeta: No se pudo conectar con el servidor.');
    await expect(upload()).rejects.toThrow('Recuperación de la carga: El servidor no pudo completar la operación (HTTP 503).');
    await expect(upload()).rejects.toThrow('document temporarily unavailable');
    await expect(upload()).resolves.toEqual({ id: 12 });
    expect(requestJson.mock.calls.map(([path]) => path)).toEqual([
      '/document-uploads', '/document-uploads/upload/chunks/0', '/document-uploads/upload/complete',
      '/document-uploads/upload', '/document-uploads/upload', '/documents/12',
      '/document-uploads/upload', '/documents/12',
    ]);
    expect(localStorage.getItem(RESUMABLE_UPLOAD_STORAGE_KEY)).toBeNull();
  });

  it('persists its optional relation with the resumable upload session', async () => {
    requestJson.mockImplementation((path) => {
      if (path === '/document-uploads') return Promise.resolve({ uploadId: '00000000-0000-4000-8000-000000000001', chunkCount: 3, nextChunk: 0 });
      if (path.endsWith('/complete')) return Promise.resolve({ id: 44 });
      return Promise.resolve({});
    });
    await uploadFileResumably({
      file: new File([new Uint8Array(FILE_UPLOAD_CHUNK_SIZE * 2 + 1)], 'video.mp4', { type: 'video/mp4' }),
      metadata: { caseId: 12, categoryId: 7, originCode: 'TALLER' },
      relation: { caseId: 12, entityType: 'CASO', entityId: 12, moduleCode: 'PRESUPUESTO' },
    });
    expect(JSON.parse(requestJson.mock.calls[0][1].body)).not.toHaveProperty('checksumSha256');
    expect(JSON.parse(requestJson.mock.calls[0][1].body)).toMatchObject({ relation: { caseId: 12, entityType: 'CASO', entityId: 12, moduleCode: 'PRESUPUESTO' } });
    expect(requestJson.mock.calls.filter(([path]) => path.includes('/chunks/')).every(([, options]) => options.headers == null)).toBe(true);
    expect(requestJson.mock.calls.map(([path]) => path)).toEqual([
      '/document-uploads',
      '/document-uploads/00000000-0000-4000-8000-000000000001/chunks/0',
      '/document-uploads/00000000-0000-4000-8000-000000000001/chunks/1',
      '/document-uploads/00000000-0000-4000-8000-000000000001/chunks/2',
      '/document-uploads/00000000-0000-4000-8000-000000000001/complete',
    ]);
  });

  it('allows a global upload without a relation', async () => {
    requestJson.mockImplementation((path) => path === '/document-uploads'
      ? Promise.resolve({ uploadId: '00000000-0000-4000-8000-000000000002', chunkCount: 1, nextChunk: 0 })
      : path.endsWith('/complete') ? Promise.resolve({ id: 45 }) : Promise.resolve({}));
    await uploadFileResumably({ file: new File(['logo'], 'logo.png', { type: 'image/png' }), metadata: { categoryId: 4, originCode: 'TALLER' } });
    expect(JSON.parse(requestJson.mock.calls[0][1].body)).toMatchObject({ caseId: null, categoryId: 4, fileName: 'logo.png' });
    expect(requestJson.mock.calls.map(([path]) => path)).not.toContain('/documents/45/relations');
  });

  it('resumes an active matching upload from its next chunk', async () => {
    const file = new File([new Uint8Array(FILE_UPLOAD_CHUNK_SIZE * 3)], 'video.mp4', { type: 'video/mp4', lastModified: 123 });
    const identity = JSON.stringify({ name: file.name, type: file.type, size: file.size, lastModified: file.lastModified, webkitRelativePath: '' });
    const createRequest = { caseId: 12, categoryId: 7, originCode: 'TALLER', fileName: file.name, mimeType: file.type, sizeBytes: file.size, chunkCount: 3, relation: null };
    localStorage.setItem(RESUMABLE_UPLOAD_STORAGE_KEY, JSON.stringify({ sessions: { [identity]: { uploadId: '00000000-0000-4000-8000-000000000003', requestFingerprint: JSON.stringify({ createRequest, relation: null }) } } }));
    requestJson.mockImplementation((path) => {
      if (path === '/document-uploads/00000000-0000-4000-8000-000000000003') return Promise.resolve({ uploadId: '00000000-0000-4000-8000-000000000003', chunkCount: 3, nextChunk: 2, status: 'ACTIVA', expiresAt: '2099-01-01T00:00:00Z' });
      if (path.endsWith('/complete')) return Promise.resolve({ id: 46 });
      return Promise.resolve({});
    });

    await uploadFileResumably({ file, metadata: { caseId: 12, categoryId: 7, originCode: 'TALLER' } });

    expect(requestJson.mock.calls.map(([path]) => path)).toEqual([
      '/document-uploads/00000000-0000-4000-8000-000000000003',
      '/document-uploads/00000000-0000-4000-8000-000000000003/chunks/2',
      '/document-uploads/00000000-0000-4000-8000-000000000003/complete',
    ]);
    expect(localStorage.getItem(RESUMABLE_UPLOAD_STORAGE_KEY)).toBeNull();
  });

  it('removes a stale mapping and creates a new upload session', async () => {
    const file = new File(['logo'], 'logo.png', { type: 'image/png' });
    const identity = JSON.stringify({ name: file.name, type: file.type, size: file.size, lastModified: file.lastModified, webkitRelativePath: '' });
    const createRequest = { categoryId: 4, originCode: 'TALLER', caseId: null, fileName: file.name, mimeType: file.type, sizeBytes: file.size, chunkCount: 1, relation: null };
    localStorage.setItem(RESUMABLE_UPLOAD_STORAGE_KEY, JSON.stringify({ sessions: { [identity]: { uploadId: 'stale-upload', requestFingerprint: JSON.stringify({ createRequest, relation: null }) } } }));
    requestJson.mockImplementation((path) => {
      if (path === '/document-uploads/stale-upload') return Promise.reject(Object.assign(new Error('[404] No existe la sesion de carga'), { httpStatus: 404 }));
      if (path === '/document-uploads') return Promise.resolve({ uploadId: '00000000-0000-4000-8000-000000000004', chunkCount: 1, nextChunk: 0 });
      if (path.endsWith('/complete')) return Promise.resolve({ id: 47 });
      return Promise.resolve({});
    });

    await uploadFileResumably({ file, metadata: { categoryId: 4, originCode: 'TALLER' } });

    expect(requestJson.mock.calls.map(([path]) => path)).toEqual([
      '/document-uploads/stale-upload',
      '/document-uploads',
      '/document-uploads/00000000-0000-4000-8000-000000000004/chunks/0',
      '/document-uploads/00000000-0000-4000-8000-000000000004/complete',
    ]);
    expect(localStorage.getItem(RESUMABLE_UPLOAD_STORAGE_KEY)).toBeNull();
  });
});
