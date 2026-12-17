import type { ShennongDocumentPreviewDocx, ShennongDocumentPreviewLoaders, ShennongDocumentPreviewPdf, ShennongDocumentPreviewPdfPage, ShennongDocumentPreviewReadOperation, ShennongDocumentPreviewXlsx } from '../types';

import { expectTypeOf, it } from 'vitest';

it('requires synchronous operations and permits readonly neutral workbook output', () => {
  const workbook: ShennongDocumentPreviewXlsx = { format: 'xlsx', sheets: [{ name: '只读', rows: [['0']] }] as const, dispose: async () => {} };
  const task: ShennongDocumentPreviewReadOperation<ShennongDocumentPreviewXlsx> = { result: Promise.resolve(workbook), dispose: async () => {} };
  const readers: ShennongDocumentPreviewLoaders = { xlsx: () => task };
  expectTypeOf(readers).toMatchTypeOf<ShennongDocumentPreviewLoaders>();
  // @ts-expect-error A promise-only reader cannot dispose while parsing is pending.
  const oldReader: ShennongDocumentPreviewLoaders = { xlsx: async () => workbook };
  // @ts-expect-error Public input accepts bytes, not a URL or third-party object.
  readers.xlsx!({ bytes: 'https://external.test', signal: new AbortController().signal });
  expectTypeOf(oldReader).toMatchTypeOf<ShennongDocumentPreviewLoaders>();
});

it('uses format discriminants, neutral PDF frames and DOCX without a pageCount requirement', () => {
  const word: ShennongDocumentPreviewDocx = { format: 'docx', html: '', css: '', scopeClass: 'document', dispose: async () => {} };
  expectTypeOf(word).toMatchTypeOf<ShennongDocumentPreviewDocx>();
  // @ts-expect-error Legacy kind handles are not part of the public contract.
  const legacy: ShennongDocumentPreviewDocx = { kind: 'docx', html: '', css: '', scopeClass: 'document', dispose: async () => {} };
  // @ts-expect-error Dimensions use pixel units and RGBA, not third-party canvas objects.
  const legacyFrame: ShennongDocumentPreviewPdfPage = { width: 1, height: 1, canvas: {}, dispose: async () => {} };
  const pdf: ShennongDocumentPreviewPdf = { format: 'pdf', pageCount: 1, renderPage: async () => ({ widthPx: 1, heightPx: 1, rgba: new Uint8ClampedArray(4), dispose: async () => {} }), dispose: async () => {} };
  // @ts-expect-error PDF rendering takes the exact neutral request object, not a positional page number.
  pdf.renderPage(1);
  // @ts-expect-error Workbook output cannot mutate the readonly rows.
  const appendRow = (book: ShennongDocumentPreviewXlsx) => book.sheets[0]!.rows.push(['changed']);
  expectTypeOf(legacy).toMatchTypeOf<ShennongDocumentPreviewDocx>();
  expectTypeOf(legacyFrame).toMatchTypeOf<ShennongDocumentPreviewPdfPage>();
  expectTypeOf(appendRow).toBeFunction();
});
