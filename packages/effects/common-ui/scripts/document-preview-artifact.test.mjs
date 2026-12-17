import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { validatePackedCommonUi } from './document-preview-artifact.mjs';
import { COMMON_UI_BASELINE_VERSION, COMMON_UI_PREVIEW_VERSION, hashFile, listTarFiles, verifyArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { missingJointInputs } from './document-preview-joint-browser.mjs';
import { compareDeclarationDiagnostics } from './document-preview-type-baseline.mjs';

function syntheticFixture(action) {
  const directory = mkdtempSync(resolve(tmpdir(), 'preview-artifact-negative-'));
  const baseline = resolve(directory, 'baseline'), packed = resolve(directory, 'artifact/package');
  const write = (root, path, content) => { const output = resolve(root, path); mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, content); };
  const original = { name: '@shennong/common-ui', version: COMMON_UI_BASELINE_VERSION, main: './dist/index.mjs', module: './dist/index.mjs', types: './dist/src/index.d.ts', sideEffects: ['**/*.css'], exports: { '.': { types: './dist/src/index.d.ts', default: './dist/index.mjs' }, './antdv': { types: './dist/src/antdv/index.d.ts', default: './dist/antdv.mjs' }, './style.css': './dist/common-ui.css' } };
  const candidate = { ...original, version: COMMON_UI_PREVIEW_VERSION, exports: { ...original.exports, './document-preview': { types: './dist/document-preview/index.d.ts', default: './dist/document-preview/index.mjs' } } };
  for (const root of [baseline, packed]) {
    write(root, 'package.json', JSON.stringify(root === baseline ? original : candidate));
    for (const path of ['dist/index.mjs', 'dist/antdv.mjs', 'dist/common-ui.css', 'dist/src/index.d.ts', 'dist/src/antdv/index.d.ts']) write(root, path, '/* exact synthetic old baseline */');
  }
  write(packed, 'dist/document-preview/index.mjs', "import './style.css'; export const ShennongDocumentPreview = {};");
  write(packed, 'dist/document-preview/style.css', '.sn-document-preview { display:flex }');
  write(packed, 'dist/document-preview/index.d.ts', 'export interface ShennongDocumentPreviewProps {}');
  try { return action({ directory, baseline, packed, candidate, write }); }
  finally { rmSync(directory, { recursive: true, force: true }); }
}
test('synthetic tar gate preserves exact old root/antdv/CSS/exports; not real package certification', () => syntheticFixture(({ baseline, packed }) => {
  const result = validatePackedCommonUi(packed, baseline);
  assert.equal(Object.keys(result.baselineHashes).length, 5);
  assert.equal(result.neutralDeclarations, 1);
}));
for (const [name, path, text] of [
  ['old root SHA', 'dist/index.mjs', 'changed'], ['old CSS SHA', 'dist/common-ui.css', 'changed'],
  ['engine leak', 'dist/document-preview/index.mjs', "import './style.css'; import 'pdfjs-dist';"],
  ['Node leak', 'dist/document-preview/index.mjs', "import './style.css'; import 'node:fs';"],
  ['DOM declaration leak', 'dist/document-preview/index.d.ts', 'export interface Props { host: HTMLElement }'],
  ['declaration escape', 'dist/document-preview/index.d.ts', 'export * from "../src/index";'],
]) test(`rejects ${name}`, () => syntheticFixture(({ baseline, packed, write }) => {
  write(packed, path, text); assert.throws(() => validatePackedCommonUi(packed, baseline));
}));
test('rejects changed old public export even when the output exists', () => syntheticFixture(({ baseline, packed, candidate, write }) => {
  candidate.exports['.'].default = './dist/antdv.mjs'; write(packed, 'package.json', JSON.stringify(candidate));
  assert.throws(() => validatePackedCommonUi(packed, baseline), /Old public export/);
}));
test('real synthetic archive identity rejects mutation, omitted hashes, and extra extracted files', () => syntheticFixture(({ directory, packed, write }) => {
  const archive = resolve(directory, 'actual-synthetic.tgz');
  execFileSync('tar', ['-czf', archive, '-C', dirname(packed), 'package']);
  const receiptPath = resolve(directory, 'common-ui-artifact.json');
  const receipt = { status: 'passed', archivePath: archive, packedRoot: packed, sha256: hashFile(archive), version: COMMON_UI_PREVIEW_VERSION, fileHashes: Object.fromEntries(listTarFiles(archive).map((path) => [path, hashFile(resolve(packed, path))])) };
  const save = () => writeFileSync(receiptPath, JSON.stringify(receipt));
  save(); verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION);
  delete receipt.fileHashes['package.json']; save();
  assert.throws(() => verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION), /hash every/);
  receipt.fileHashes['package.json'] = hashFile(resolve(packed, 'package.json')); save();
  write(packed, 'dist/index.mjs', 'mutation');
  assert.throws(() => verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION), /artifact changed/);
  write(packed, 'dist/index.mjs', '/* exact synthetic old baseline */');
  write(packed, 'dist/unexpected.mjs', 'extra');
  assert.throws(() => verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION), /file list changed/);
}));
test('missing actual tar blocks browser; Word/Excel no longer waits for deferred PDF', () => {
  assert.deepEqual(missingJointInputs([]).blockers.map((text) => text.split(':')[0]), ['ACTUAL_SAME_TAR']);
  const entry = resolve(dirname(fileURLToPath(import.meta.url)), 'document-preview-joint-browser.mjs');
  const result = spawnSync(process.execPath, [entry], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  const report = JSON.parse(result.stderr);
  assert.equal(report.status, 'BLOCKED'); assert.equal(report.browserStarted, false); assert.equal(report.published, false);
});
test('strict old diagnostics must match exactly; new declarations/consumer errors never waived', () => {
  const diagnostic = { file: { fileName: '/old/legacy.d.ts', isDeclarationFile: true }, start: 3, code: 2307, messageText: 'old missing dependency' };
  const same = { ...diagnostic, file: { ...diagnostic.file, fileName: '/candidate/legacy.d.ts' } };
  assert.deepEqual(compareDeclarationDiagnostics([same], [diagnostic], '/candidate', '/old'), { strictZeroDiagnostics: false, candidateDiagnostics: 1, baselineDiagnostics: 1, newDiagnostics: 0 });
  assert.throws(() => compareDeclarationDiagnostics([{ ...same, code: 2344 }], [diagnostic], '/candidate', '/old'));
  assert.throws(() => compareDeclarationDiagnostics([{ ...same, file: { fileName: '/candidate/dist/document-preview/index.d.ts', isDeclarationFile: true } }], [diagnostic], '/candidate', '/old'), /New preview/);
  assert.throws(() => compareDeclarationDiagnostics([{ ...same, file: { ...same.file, isDeclarationFile: false } }], [diagnostic], '/candidate', '/old'), /Consumer\/source/);
});
