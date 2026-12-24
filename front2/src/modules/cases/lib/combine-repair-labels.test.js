// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { expect, it, vi } from 'vitest';
import { combineRepairLabels } from './combine-repair-labels';

it.each([1, 3])('combines %i original labels into a single PDF without changing their dimensions', async (count) => {
  const parts = Array.from({ length: count }, (_, index) => ({ id: index + 1 }));
  const getLabel = vi.fn(async (id) => {
    const individual = await PDFDocument.create();
    individual.addPage([100 + id, 75]);
    return new Blob([await individual.save()]);
  });

  const blob = await combineRepairLabels(parts, getLabel);
  const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  expect(blob.type).toBe('application/pdf');
  expect(getLabel.mock.calls).toEqual(parts.map(({ id }) => [id]));
  expect(pdf.getPages().map((page) => page.getSize())).toEqual(parts.map(({ id }) => ({ width: 100 + id, height: 75 })));
});

it('does not generate a partial PDF if a label is unavailable', async () => {
  await expect(combineRepairLabels([{ id: 8, description: 'Puerta' }], async () => {
    throw new Error('Etiqueta no disponible');
  })).rejects.toThrow('No pude preparar la etiqueta de Puerta');
});
