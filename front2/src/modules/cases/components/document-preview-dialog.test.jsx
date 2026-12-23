import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentPreviewDialog } from './document-preview-dialog';

const documents = [
  { documentId: 1, fileName: 'foto.jpg', mimeType: 'image/jpeg' },
  { documentId: 2, fileName: 'informe.pdf', mimeType: 'application/pdf' },
  { documentId: 3, fileName: 'planilla.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
];

describe('DocumentPreviewDialog', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('navigates through the folder attachments and keeps download available for unsupported files', async () => {
    const user = userEvent.setup();
    const fetchBlob = vi.fn((document) => Promise.resolve(new Blob(['file'], { type: document.mimeType })));
    const onDownload = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() });

    render(<DocumentPreviewDialog documents={documents} initialDocument={documents[0]} fetchBlob={fetchBlob} onDownload={onDownload} onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('1 de 3')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('3 de 3')).toBeInTheDocument();
    expect(screen.getByText(/no se puede visualizar/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /descargar/i }));
    expect(onDownload).toHaveBeenCalledWith(documents[2]);
  });
});
