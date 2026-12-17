import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { COMMON_UI_BASELINE_VERSION, COMMON_UI_PREVIEW_VERSION, hashFile, listTarFiles, verifyArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { verifyTypeBaseline } from './document-preview-type-baseline.mjs';

export function collectOldArtifacts(manifest) {
  const outputs = Object.values(manifest.exports).flatMap((entry) => typeof entry === 'string' ? [entry] : Object.values(entry));
  return [...new Set(['dist/index.mjs', 'dist/antdv.mjs', 'dist/common-ui.css', ...outputs.map((path) => path.replace(/^\.\//, ''))])].sort();
}
export function validatePackedCommonUi(packedRoot, baselineRoot) {
  const manifest = JSON.parse(readFileSync(resolve(packedRoot, 'package.json'), 'utf8'));
  const baseline = JSON.parse(readFileSync(resolve(baselineRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.name, '@shennong/common-ui');
  assert.equal(manifest.version, COMMON_UI_PREVIEW_VERSION);
  assert.equal(baseline.name, manifest.name);
  assert.equal(baseline.version, COMMON_UI_BASELINE_VERSION, 'Require the actual installed pre-preview common-ui baseline');
  assert.deepEqual(Object.keys(manifest.exports).sort(), [...Object.keys(baseline.exports), './document-preview'].sort());
  for (const [name, contract] of Object.entries(baseline.exports)) assert.deepEqual(manifest.exports[name], contract, `Old public export changed ${name}`);
  for (const name of ['main', 'module', 'types', 'sideEffects']) assert.deepEqual(manifest[name], baseline[name]);
  assert.deepEqual(manifest.exports['./document-preview'], { types: './dist/document-preview/index.d.ts', default: './dist/document-preview/index.mjs' });
  const baselineHashes = {};
  for (const path of collectOldArtifacts(baseline)) {
    const expected = hashFile(resolve(baselineRoot, path));
    assert.equal(hashFile(resolve(packedRoot, path)), expected, `Old root/antdv/CSS/declaration changed ${path}`);
    baselineHashes[path] = expected;
  }
  for (const contract of Object.values(manifest.exports)) for (const path of typeof contract === 'string' ? [contract] : Object.values(contract)) {
    assert(path.startsWith('./dist/') && !path.includes('..'), `Non-artifact public export ${path}`);
    assert(existsSync(resolve(packedRoot, path)), `Missing public artifact ${path}`);
  }
  const bundle = readFileSync(resolve(packedRoot, 'dist/document-preview/index.mjs'), 'utf8');
  assert.match(bundle, /import\s*['"]\.\/style\.css['"]/);
  assert.doesNotMatch(bundle, /pdfjs-dist|docx-preview|css-tree|dompurify|exceljs|@shennong\/plugins|node:/i);
  assert.match(readFileSync(resolve(packedRoot, 'dist/document-preview/style.css'), 'utf8'), /\.sn-document-preview/);
  const declarations = new Set();
  function inspect(path) {
    if (declarations.has(path)) return;
    declarations.add(path);
    const text = readFileSync(path, 'utf8');
    assert.doesNotMatch(text, /pdfjs|docx-preview|css-tree|DOMPurify|exceljs|node:|from ['"]vite|\b(?:HTMLElement|HTMLCanvasElement|Worker|PDFDocumentProxy|Workbook)\b/);
    for (const match of text.matchAll(/(?:from\s+|import\s*\()['"](\.[^'"]+)['"]/g)) {
      const absolute = resolve(dirname(path), match[1]);
      const target = [absolute, absolute + '.d.ts', absolute.replace(/\.m?js$/, '.d.ts')].find((candidate) => existsSync(candidate));
      assert(target, `Missing referenced declaration ${match[1]}`);
      const within = relative(resolve(packedRoot, 'dist/document-preview'), target);
      assert(!isAbsolute(within) && !within.split(/[\\/]/).includes('..'), 'Declaration escaped preview artifact');
      inspect(target);
    }
  }
  inspect(resolve(packedRoot, manifest.exports['./document-preview'].types));
  return { manifest, baselineHashes, neutralDeclarations: declarations.size };
}
export function compilePublicConsumer(scratch, packedRoot, toolchainRoot) {
  assert(existsSync(resolve(toolchainRoot, 'node_modules/vue/package.json')), 'Require installed consumer dependencies, not workspace source aliases');
  assert(!existsSync(resolve(packedRoot, 'node_modules')), 'Do not overwrite a pre-existing dependency directory');
  const installed = realpathSync(resolve(toolchainRoot, 'node_modules/@shennong/common-ui'));
  const dependencyRoot = resolve(installed, '../..');
  assert(existsSync(resolve(dependencyRoot, '@shennong-core/popup-ui/package.json')), 'Require actual pnpm package dependency tree');
  symlinkSync(dependencyRoot, resolve(packedRoot, 'node_modules'), 'junction');
  mkdirSync(resolve(scratch, 'node_modules/@shennong'), { recursive: true });
  symlinkSync(packedRoot, resolve(scratch, 'node_modules/@shennong/common-ui'), 'junction');
  const consumer = resolve(scratch, 'public-consumer.ts');
  writeFileSync(consumer, `
import { ShennongDocumentPreview, type ShennongDocumentPreviewProps, type ShennongDocumentPreviewDocx } from '@shennong/common-ui/document-preview';
import * as root from '@shennong/common-ui';
import * as antdv from '@shennong/common-ui/antdv';
const word: ShennongDocumentPreviewDocx = { format: 'docx', html: '', css: '', scopeClass: 'safe', dispose: async () => {} };
const settings: ShennongDocumentPreviewProps = { active: true, sourceKey: 'test', format: 'docx', read: async () => new Uint8Array([1]), loaders: { docx: () => ({ result: Promise.resolve(word), dispose: async () => {} }) } };
void ShennongDocumentPreview; void settings; void root; void antdv;
// @ts-expect-error Promise-only readers cannot release pending work.
const promiseOnly: ShennongDocumentPreviewProps['loaders'] = { docx: async () => word };
// @ts-expect-error DOM owners cannot be passed into the neutral public props.
const leakingDom: ShennongDocumentPreviewProps = { ...settings, host: document.body };
// @ts-expect-error A legacy kind discriminant is not a valid result.
const oldHandle: ShennongDocumentPreviewDocx = { kind: 'docx', html: '', css: '', scopeClass: 'safe', dispose: async () => {} };
void promiseOnly; void leakingDom; void oldHandle;
`, { flag: 'wx' });
  const options = { noEmit: true, strict: true, skipLibCheck: false, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'] };
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([consumer], options));
  return verifyTypeBaseline(scratch, diagnostics, packedRoot, toolchainRoot, options);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [archiveInput, baselineInput, toolchainInput, receiptInput] = process.argv.slice(2);
  assert(archiveInput && baselineInput && toolchainInput && receiptInput, 'Usage: artifact <actual tar> <installed baseline> <installed consumer> <new receipt>');
  const archive = resolve(archiveInput), receiptPath = resolve(receiptInput);
  const sha256 = hashFile(archive);
  const files = listTarFiles(archive);
  for (const path of files) assert(/^(?:dist\/|package\.json$|README\.md$|LICENSE)/.test(path), `Unexpected packed file ${path}`);
  const scratch = resolve(dirname(receiptPath), 'artifact');
  mkdirSync(scratch);
  execFileSync('tar', ['-xf', archive, '-C', scratch]);
  const packedRoot = resolve(scratch, 'package');
  const { baselineHashes, neutralDeclarations } = validatePackedCommonUi(packedRoot, resolve(baselineInput));
  const fileHashes = Object.fromEntries(files.map((path) => [path, hashFile(resolve(packedRoot, path))]));
  const publicTypeBaseline = compilePublicConsumer(scratch, packedRoot, resolve(toolchainInput));
  assert.equal(hashFile(archive), sha256, 'Tar changed during checks');
  const receipt = { status: 'passed', archivePath: archive, packedRoot, sha256, version: COMMON_UI_PREVIEW_VERSION, baselineVersion: COMMON_UI_BASELINE_VERSION, baselineHashes, fileHashes, publicTypeBaseline, neutralDeclarations };
  writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), { flag: 'wx' });
  verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION);
  console.log(JSON.stringify(receipt, null, 2));
}

