import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

export function compareDeclarationDiagnostics(candidate, baseline, candidateRoot, baselineRoot) {
  const normalize = (diagnostic, root) => JSON.stringify({
    file: diagnostic.file?.fileName.replaceAll('\\', '/').replace(root.replaceAll('\\', '/'), '<old-common-ui>'),
    start: diagnostic.start, code: diagnostic.code,
    message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
  });
  for (const diagnostic of candidate) {
    assert(diagnostic.file?.isDeclarationFile, 'Consumer/source errors cannot be accepted as old library diagnostics');
    assert(!diagnostic.file.fileName.replaceAll('\\', '/').includes('/dist/document-preview/'), 'New preview declaration error');
  }
  const expected = baseline.map((diagnostic) => normalize(diagnostic, baselineRoot)).sort();
  const actual = candidate.map((diagnostic) => normalize(diagnostic, candidateRoot)).sort();
  assert.deepEqual(actual, expected, 'Strict declaration diagnostics differ from the identical installed old-package consumer');
  return { strictZeroDiagnostics: actual.length === 0, candidateDiagnostics: actual.length, baselineDiagnostics: expected.length, newDiagnostics: 0 };
}

export function verifyTypeBaseline(scratch, candidateDiagnostics, candidateRoot, toolchainRoot, options) {
  const installed = realpathSync(resolve(toolchainRoot, 'node_modules/@shennong/common-ui'));
  const baselineScratch = resolve(scratch, 'baseline-consumer');
  mkdirSync(resolve(baselineScratch, 'node_modules/@shennong'), { recursive: true });
  symlinkSync(installed, resolve(baselineScratch, 'node_modules/@shennong/common-ui'), 'junction');
  const entry = resolve(baselineScratch, 'old-public-consumer.ts');
  writeFileSync(entry, "import * as root from '@shennong/common-ui'; import * as antdv from '@shennong/common-ui/antdv'; void root; void antdv;", { flag: 'wx' });
  const paths = Object.fromEntries(Object.entries(options.paths ?? {}).filter(([key]) => !key.startsWith('@shennong/common-ui')));
  const baseline = ts.getPreEmitDiagnostics(ts.createProgram([entry], { ...options, paths }));
  const serialize = (diagnostics) => diagnostics.map((diagnostic) => ({ file: diagnostic.file?.fileName, start: diagnostic.start, code: diagnostic.code, message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n') }));
  writeFileSync(resolve(scratch, 'strict-type-diagnostics.json'), JSON.stringify({ options: { strict: true, skipLibCheck: false }, candidate: serialize(candidateDiagnostics), baseline: serialize(baseline) }, null, 2), { flag: 'wx' });
  return compareDeclarationDiagnostics(candidateDiagnostics, baseline, candidateRoot, installed);
}
