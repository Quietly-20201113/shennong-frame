import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { createPreviewValidationStages, runPreviewValidation } from './verify-document-preview.mjs';
import { PREVIEW_VERSION, hashPreviewFile, verifyPreviewArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { assertPreviewPublicationBoundary, assertPreviewRuntimeText } from './document-preview-publication-boundary.mjs';

const stages = createPreviewValidationStages();
test('has exactly eight ordered checks, no publication, preview-only isolated configs', () => {
  assert.equal(stages.length, 8);
  assert.match(stages[0].name, /full type/);
  assert.match(stages[5].name, /actual pack/);
  assert.match(stages[7].name, /same-tar.*DOCX XLSX/);
  assert.ok(!stages.some((stage) => stage.args.includes('publish')));
});
for (const index of stages.keys()) {
  test(`stops and forbids continuation on stage ${index + 1}`, () => {
    let count = 0;
    assert.throws(() => runPreviewValidation(stages, () => ({ status: count++ === index ? 23 : 0 }), () => assert.fail('Partial success cannot continue')), /failed \(23\)/);
    assert.equal(count, index + 1);
  });
}
test('records real nonzero child failure and never starts the next stage', () => {
  let calls = 0;
  assert.throws(() => runPreviewValidation([
    { name: 'real failure', cwd: process.cwd(), args: ['-e', 'process.exit(23)'] },
    { name: 'unreachable', cwd: process.cwd(), args: ['-e', 'process.exit(0)'] },
  ], (...args) => { calls++; return spawnSync(...args); }), /failed \(23\)/);
  assert.equal(calls, 1);
});
test('preserves spawn cause', () => {
  const error = new Error('spawn failed');
  assert.throws(() => runPreviewValidation(stages, () => ({ status: null, error })), (failure) => failure.cause === error);
});
test('rejects signal termination', () => assert.throws(() => runPreviewValidation(stages, () => ({ status: null, signal: 'SIGTERM' })), /SIGTERM/));
test('continuation is possible only after all eight checks', () => {
  let count = 0;
  runPreviewValidation(stages, () => { count++; return { status: 0 }; }, () => assert.equal(count, 8));
});
function fixture() {
  const root = mkdtempSync(resolve(process.cwd(), 'node_modules/.preview-identity-'));
  const packedRoot = resolve(root, 'artifact/package');
  mkdirSync(packedRoot, { recursive: true });
  const archive = resolve(root, 'candidate.tgz');
  const receiptPath = resolve(root, 'artifact.json');
  writeFileSync(archive, 'controlled tar');
  writeFileSync(resolve(packedRoot, 'package.json'), '{}');
  const receipt = { status: 'passed', version: PREVIEW_VERSION, archivePath: archive, sha256: hashPreviewFile(archive), packedRoot, fileHashes: { 'package.json': hashPreviewFile(resolve(packedRoot, 'package.json')) } };
  writeFileSync(receiptPath, JSON.stringify(receipt));
  return { root, archive, receiptPath, packedRoot, receipt };
}
test('accepts the exact tar receipt', () => { const f = fixture(); assert.deepEqual(verifyPreviewArtifactIdentity(f.receiptPath, f.archive), f.receipt); });
test('rejects mutated tar', () => { const f = fixture(); writeFileSync(f.archive, 'changed'); assert.throws(() => verifyPreviewArtifactIdentity(f.receiptPath, f.archive), /SHA256/); });
test('rejects mutated extracted file', () => { const f = fixture(); writeFileSync(resolve(f.packedRoot, 'package.json'), 'changed'); assert.throws(() => verifyPreviewArtifactIdentity(f.receiptPath, f.archive), /Extracted/); });
test('rejects another tar with copied identical bytes', () => { const f = fixture(); const other = resolve(f.root, 'other.tgz'); writeFileSync(other, 'controlled tar'); assert.throws(() => verifyPreviewArtifactIdentity(f.receiptPath, other), /Different/); });
test('rejects unrelated extracted receipt', () => { const f = fixture(); f.receipt.packedRoot = resolve(f.root, 'other'); writeFileSync(f.receiptPath, JSON.stringify(f.receipt)); assert.throws(() => verifyPreviewArtifactIdentity(f.receiptPath, f.archive), /Unrelated/); });
const activeManifest = { exports: { './document-preview/docx': {}, './document-preview/xlsx': {} }, dependencies: {} };
test('accepts only the two active exports and no deferred files', () => assertPreviewPublicationBoundary(activeManifest, ['package/dist/document-preview/docx/index.mjs']));
for (const name of ['pdf', 'vite']) test(`rejects deferred ${name} export`, () => assert.throws(() => assertPreviewPublicationBoundary({ ...activeManifest, exports: { ...activeManifest.exports, [`./document-preview/${name}`]: {} } }, []), /Only DOCX/));
for (const kind of ['dependencies', 'optionalDependencies', 'peerDependencies']) test(`rejects PDF ${kind}`, () => assert.throws(() => assertPreviewPublicationBoundary({ ...activeManifest, [kind]: { 'pdfjs-dist': '6.4.299' } }, []), /runtime dependency/));
for (const name of ['pdf/index.mjs', 'vite/index.mjs', 'assets/pdfjs/manifest.json']) test(`rejects stale output ${name}`, () => assert.throws(() => assertPreviewPublicationBoundary(activeManifest, [`package/dist/document-preview/${name}`]), /Deferred file/));
for (const code of ['import("pdfjs-dist")', 'interface PdfPreviewHandle {}', 'import fs from "node:fs"', 'import { x } from "vite"']) test(`rejects hidden preview output ${code}`, () => assert.throws(() => assertPreviewRuntimeText('chunk', code), /Deferred\/Node/));
