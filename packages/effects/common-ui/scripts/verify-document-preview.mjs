import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export async function verifyDocumentPreview(packageRoot = new URL('../', import.meta.url)) {
  const read = (path) => readFile(new URL(path, packageRoot), 'utf8');
  const manifest = JSON.parse(await read('package.json'));
  assert.deepEqual(manifest.exports['./document-preview'], { types: './src/document-preview/index.ts', default: './src/document-preview/index.ts' });
  assert.deepEqual(manifest.publishConfig.exports['./document-preview'], { types: './dist/document-preview/index.d.ts', default: './dist/document-preview/index.mjs' });
  const bundle = await read('dist/document-preview/index.mjs');
  const css = await read('dist/document-preview/style.css');
  const declarations = await read('dist/document-preview/index.d.ts');
  const types = await read('dist/document-preview/types.d.ts');
  assert.match(bundle, /ShennongDocumentPreview/);
  assert.match(bundle, /import\s*['"]\.\/style\.css['"]/);
  assert.match(bundle, /ant-design-vue/);
  assert.match(declarations, /ShennongDocumentPreview/);
  assert.match(types, /ShennongDocumentPreviewProps/);
  assert.match(types, /ShennongDocumentPreviewLoaders/);
  const engineImport = /(?:pdfjs-dist|docx-preview|dompurify|css-tree|exceljs|@shennong\/plugins|node:|vite\/)/i;
  assert.doesNotMatch(bundle, engineImport);
  assert.doesNotMatch(types, /(?:HTMLElement|HTMLCanvasElement|Worker|DocumentProxy|Vite|node:|pdfjs|docx-preview|exceljs)/);
  assert.match(css, /\.sn-document-preview/);
  for (const name of ['index.mjs', 'antdv.mjs', 'common-ui.css']) assert.doesNotMatch(await read(`dist/${name}`), /sn-document-preview|ShennongDocumentPreview|document-preview\/style/);
  for (const name of ['dist/src/index.d.ts', 'dist/src/antdv/index.d.ts']) assert.doesNotMatch(await read(name), /document-preview/);
  const entries = await readdir(new URL('dist/document-preview/', packageRoot));
  assert(!entries.includes('__tests__'), 'published declarations must exclude tests');
  return { entries, independentCss: true, neutralTypes: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await verifyDocumentPreview();
  process.stdout.write('common-ui independent document preview export/CSS/type gates passed\n');
}
