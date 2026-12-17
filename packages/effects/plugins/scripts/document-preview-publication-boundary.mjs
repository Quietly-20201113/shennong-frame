import assert from 'node:assert/strict';

export const PREVIEW_FORMATS = ['docx', 'xlsx'];

export function assertPreviewPublicationBoundary(manifest, archiveFiles) {
  const exports = Object.keys(manifest.exports).filter((key) => key.startsWith('./document-preview/')).sort();
  assert.deepEqual(exports, PREVIEW_FORMATS.map((format) => `./document-preview/${format}`), 'Only DOCX/XLSX preview exports may ship');
  for (const kind of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(manifest[kind] ?? {})) {
      assert.ok(!/pdfjs|embedpdf|pdfium/i.test(name), `Deferred PDF runtime dependency ${name}`);
    }
  }
  for (const path of archiveFiles) {
    assert.ok(!/document-preview\/(?:pdf|vite|assets)(?:\/|\.)|pdfjs|pdfium|embedpdf/i.test(path), `Deferred file ${path}`);
  }
}

export function assertPreviewRuntimeText(path, text) {
  assert.ok(!/pdfjs|pdfium|embedpdf|virtual:shennong-document-preview-assets|PdfPreview|PdfPageFrame|createPdfPreviewOperation|shennongDocumentPreviewAssets|node:|from\s*['"]vite['"]/i.test(text), `Deferred/Node code in preview output ${path}`);
}
