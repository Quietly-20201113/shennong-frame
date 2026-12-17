import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { compareDeclarationDiagnostics, verifyTypeBaseline } from '../document-preview-type-baseline.mjs';

export const JOINT_PUBLIC_CONSUMER_SOURCE = `
import { type ShennongDocumentPreviewLoaders, type ShennongDocumentPreviewProps } from '@shennong/common-ui/document-preview';
import { readDocxPreview } from '@shennong/plugins/document-preview/docx';
import { createXlsxPreviewOperation } from '@shennong/plugins/document-preview/xlsx';
import * as root from '@shennong/common-ui'; import * as antdv from '@shennong/common-ui/antdv';
const loaders: ShennongDocumentPreviewLoaders = { docx: readDocxPreview, xlsx: createXlsxPreviewOperation };
const props: ShennongDocumentPreviewProps = { active: true, format: 'docx', sourceKey: 'actual-tar', read: async () => new Uint8Array([1]), loaders };
// @ts-expect-error Promise-only reader loses loading-stage disposal and is not the public operation contract.
const invalid: ShennongDocumentPreviewLoaders = { docx: async (request) => readDocxPreview(request).result };
void props; void invalid; void root; void antdv;
`;

export function reuseJointPublicTypes(reportPath, ui, plugins, toolchainRoot) {
  const prior = JSON.parse(readFileSync(reportPath, 'utf8'));
  assert.equal(prior.runRoot, dirname(resolve(reportPath)));
  assert.equal(prior.commonUiSha256, ui.sha256); assert.equal(prior.pluginsSha256, plugins.sha256);
  assert.equal(prior.publicTypes?.newDiagnostics, 0, 'No missing/failed prior type check can be reused');
  const scratch = resolve(prior.runRoot, 'joint-public-types');
  assert.equal(readFileSync(resolve(scratch, 'joint-public-consumer.ts'), 'utf8'), JOINT_PUBLIC_CONSUMER_SOURCE, 'Public positive/negative contracts changed');
  const diagnostics = JSON.parse(readFileSync(resolve(scratch, 'strict-type-diagnostics.json'), 'utf8'));
  assert.deepEqual(diagnostics.options, { strict: true, skipLibCheck: false });
  const revive = (items) => items.map((item) => ({ ...item, file: item.file ? { fileName: item.file, isDeclarationFile: item.file.endsWith('.d.ts') } : undefined, messageText: item.message }));
  const result = compareDeclarationDiagnostics(revive(diagnostics.candidate), revive(diagnostics.baseline), resolve(prior.runRoot, '../artifact/package'), realpathSync(resolve(toolchainRoot, 'node_modules/@shennong/common-ui')));
  assert.deepEqual(result, prior.publicTypes);
  assert.deepEqual(result, ui.publicTypeBaseline, 'Current main same-tar declaration baseline differs');
  return { ...result, reusedFrom: resolve(reportPath), recompiled: false };
}

export function compileJointPublicTypes(runRoot, ui, plugins, toolchainRoot) {
  const scratch = resolve(runRoot, 'joint-public-types'); mkdirSync(scratch);
  const paths = {};
  for (const [receipt, packageName, keys] of [[ui, '@shennong/common-ui', ['.', './antdv', './document-preview']], [plugins, '@shennong/plugins', ['./document-preview/docx', './document-preview/xlsx']]]) {
    const manifest = JSON.parse(readFileSync(resolve(receipt.packedRoot, 'package.json'), 'utf8'));
    for (const key of keys) {
      assert(manifest.exports[key]?.types?.startsWith('./dist/'));
      paths[key === '.' ? packageName : `${packageName}/${key.slice(2)}`] = [resolve(receipt.packedRoot, manifest.exports[key].types)];
    }
  }
  const entry = resolve(scratch, 'joint-public-consumer.ts');
  writeFileSync(entry, JOINT_PUBLIC_CONSUMER_SOURCE, { flag: 'wx' });
  const options = { noEmit: true, strict: true, skipLibCheck: false, types: [], paths, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'] };
  return verifyTypeBaseline(scratch, ts.getPreEmitDiagnostics(ts.createProgram([entry], options)), ui.packedRoot, toolchainRoot, options);
}
