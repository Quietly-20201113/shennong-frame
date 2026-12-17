import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { PREVIEW_BASELINE, PREVIEW_VERSION, hashPreviewFile } from './document-preview-artifact-identity.mjs';
import { assertPreviewPublicationBoundary, assertPreviewRuntimeText } from './document-preview-publication-boundary.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [archive, baseline, receiptPath] = process.argv.slice(2).map((path) => resolve(path));
assert.ok(archive && baseline && receiptPath);
const baselineManifest = JSON.parse(readFileSync(resolve(baseline, 'package.json'), 'utf8'));
assert.equal(baselineManifest.name, '@shennong/plugins');
assert.equal(baselineManifest.version, PREVIEW_BASELINE, 'Require the actual installed XLSX .2 baseline');
const sha256 = hashPreviewFile(archive);
const archiveFiles = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/).filter((path) => !path.endsWith('/'));
for (const path of archiveFiles) {
  assert.ok(/^package\/(dist\/|package\.json$|README\.md$|OFFICE\.md$|XLSX\.md$|DOCUMENT-PREVIEW\.md$|LICENSE)/.test(path), `Unexpected tar file ${path}`);
  assert.ok(!path.includes('..') && !path.includes('\\') && !/(?:__tests__|\.npmrc|\.env|\.map$)/.test(path));
}
const scratch = resolve(dirname(receiptPath), 'artifact');
mkdirSync(scratch);
execFileSync('tar', ['-xf', archive, '-C', scratch]);
const packedRoot = resolve(scratch, 'package');
const manifest = JSON.parse(readFileSync(resolve(packedRoot, 'package.json'), 'utf8'));
assert.ok(existsSync(resolve(packedRoot, 'DOCUMENT-PREVIEW.md')), 'Publish the two-format API/lifecycle/compatibility documentation');
assert.equal(manifest.version, PREVIEW_VERSION);
const added = ['./document-preview/docx', './document-preview/xlsx'];
assertPreviewPublicationBoundary(manifest, archiveFiles);
assert.deepEqual(Object.keys(manifest.exports).sort(), [...Object.keys(baselineManifest.exports), ...added].sort());
for (const [key, contract] of Object.entries(baselineManifest.exports)) assert.deepEqual(manifest.exports[key], contract, `Old export changed ${key}`);
assert.equal(manifest.main, baselineManifest.main);
assert.equal(manifest.types, baselineManifest.types);
assert.deepEqual(manifest.sideEffects, baselineManifest.sideEffects);
assert.equal(manifest.dependencies['docx-preview'], '0.4.0');
assert.equal(manifest.dependencies.dompurify, '3.4.16');
assert.equal(manifest.dependencies['css-tree'], '3.2.1');
for (const [name, version] of [['docx', '9.8.1'], ['exceljs', '4.4.0'], ['fflate', '0.8.2']]) assert.equal(manifest.dependencies[name], version);
for (const contract of Object.values(manifest.exports)) for (const path of Object.values(contract)) {
  assert.ok(path.startsWith('./dist/') && !path.includes('..'));
  assert.ok(existsSync(resolve(packedRoot, path)), `Missing declared output ${path}`);
}
for (const path of ['dist/index.mjs', 'dist/plugins.css', ...Object.values(baselineManifest.exports).map((entry) => entry.types)]) {
  assert.equal(hashPreviewFile(resolve(packedRoot, path)), hashPreviewFile(resolve(baseline, path)), `Frozen JS/CSS/declaration changed ${path}`);
}
const rootJs = readFileSync(resolve(packedRoot, manifest.main), 'utf8');
assert.ok(!/document-preview|pdfjs|docx|exceljs|css-tree|fflate|office/i.test(rootJs), 'Heavy engine in root');
const officeJs = readFileSync(resolve(packedRoot, manifest.exports['./office'].default), 'utf8');
assert.equal(hashPreviewFile(resolve(packedRoot, manifest.exports['./office'].default)), hashPreviewFile(resolve(baseline, baselineManifest.exports['./office'].default)), 'Frozen Office JavaScript SHA changed');
assert.equal(Buffer.byteLength(officeJs), 43574);
assert.equal(hashPreviewFile(resolve(packedRoot, manifest.exports['./office'].default)), '21057034d7e29cd62d691a648d6de726e82693c24ceea123924d534ae5e52cd0');
assert.ok(!/document-preview|pdfjs|css-tree|docx-preview/.test(officeJs), 'Preview leaked into Office');
const declarations = new Set();
function inspectDeclaration(path) {
  if (declarations.has(path)) return;
  declarations.add(path);
  const text = readFileSync(path, 'utf8');
  const declaration = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  for (const statement of declaration.statements) {
    if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier) {
      assert.ok(ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text.startsWith('.'), `External public declaration ${path}`);
    }
  }
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
  const identifiers = [];
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.Identifier) identifiers.push(scanner.getTokenText());
  }
  assert.ok(!identifiers.some((name) => /^(?:HTMLElement|HTMLCanvasElement|PDFDocumentProxy|Plugin|Workbook|DOMPurify)$/.test(name)), `Non-neutral public declaration ${path}`);
  for (const match of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) inspectDeclaration(resolve(dirname(path), match[1].replace(/\.js$/, '.d.ts')));
}
for (const format of ['docx', 'xlsx']) inspectDeclaration(resolve(packedRoot, manifest.exports[`./document-preview/${format}`].types));
for (const path of archiveFiles.filter((path) => path.startsWith('package/dist/document-preview/'))) {
  assertPreviewRuntimeText(path, readFileSync(resolve(packedRoot, path.slice(8)), 'utf8'));
}
mkdirSync(resolve(scratch, 'node_modules/@shennong'), { recursive: true });
symlinkSync(packedRoot, resolve(scratch, 'node_modules/@shennong/plugins'), 'junction');
symlinkSync(resolve(packageRoot, 'node_modules'), resolve(packedRoot, 'node_modules'), 'junction');
const consumerPath = resolve(scratch, 'public-consumer.ts');
const consumer = `
import { readDocxPreview, type PreviewReadOperation, type DocxPreviewHandle } from '@shennong/plugins/document-preview/docx';
import { createXlsxPreviewOperation, type XlsxPreviewHandle } from '@shennong/plugins/document-preview/xlsx';
const request = { bytes: new ArrayBuffer(1), signal: new AbortController().signal };
const docx: PreviewReadOperation<DocxPreviewHandle> = readDocxPreview(request);
const xlsx: PreviewReadOperation<XlsxPreviewHandle> = createXlsxPreviewOperation(request);
void docx; void xlsx;
// @ts-expect-error URLs are owned by the application, not engine inputs.
readDocxPreview({ url: 'https://never-fetch.invalid/', signal: request.signal });
// @ts-expect-error PDF remains unpublished.
import { createPdfPreviewOperation } from '@shennong/plugins/document-preview/pdf';
// @ts-expect-error The PDF build adapter remains unpublished.
import { shennongDocumentPreviewAssets } from '@shennong/plugins/document-preview/vite';
// @ts-expect-error Cancellation is required.
createXlsxPreviewOperation({ bytes: request.bytes });
`;
writeFileSync(consumerPath, consumer);
const options = { noEmit: true, strict: true, skipLibCheck: false, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler };
const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([consumerPath], options));
assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCanonicalFileName: (path) => path, getCurrentDirectory: () => scratch, getNewLine: () => '\n' }));
const office = await import(pathToFileURL(resolve(packedRoot, manifest.exports['./office'].default)).href);
assert.deepEqual(Object.keys(office).sort(), ['generateWordDocument', 'parseWordImage', 'readXlsxWorkbook']);
const word = await office.generateWordDocument({ title: 'baseline', pages: [{ size: 'A4', orientation: 'portrait', marginsMm: { top: 0, right: 0, bottom: 0, left: 0 }, blocks: [{ type: 'paragraph', children: [{ type: 'text', text: '真实预览 0' }] }] }] });
assert.deepEqual([...new Uint8Array(await word.arrayBuffer()).slice(0, 4)], [80, 75, 3, 4]);
assert.equal(hashPreviewFile(archive), sha256, 'Tar changed during public checks');
const fileHashes = Object.fromEntries(archiveFiles.map((path) => [path.slice(8), hashPreviewFile(resolve(packedRoot, path.slice(8)))]));
writeFileSync(receiptPath, JSON.stringify({ status: 'passed', version: PREVIEW_VERSION, archivePath: archive, packedRoot, sha256, baselineVersion: baselineManifest.version, fileHashes, publicTypeDiagnostics: diagnostics.length }, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ status: 'passed', sha256, publicTypeDiagnostics: 0, neutralDeclarations: declarations.size, formats: ['docx', 'xlsx'], pdfPublished: false, wordBytes: word.size }, null, 2));
