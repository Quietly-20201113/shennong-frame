import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';
import { PREVIEW_VERSION, verifyPreviewArtifactIdentity } from './document-preview-artifact-identity.mjs';

export function createPreviewValidationStages(options = {}) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../../..');
  const runRoot = options.runRoot ?? resolve(frameworkRoot, 'node_modules/.preview-gate-tests');
  const baselineRoot = options.baselineRoot ?? resolve(frameworkRoot, '../../shennong-erp-admin/node_modules/@shennong/plugins');
  const typeCli = resolve(frameworkRoot, 'node_modules/vue-tsc/bin/vue-tsc.js');
  const testCli = resolve(frameworkRoot, 'node_modules/vitest/vitest.mjs');
  const viteCli = resolve(packageRoot, 'node_modules/vite/bin/vite.js');
  for (const cli of [typeCli, testCli, viteCli]) if (!existsSync(cli)) throw new Error(`Missing preview tool: ${cli}`);
  const testTargets = [
    'packages/effects/plugins/src/document-preview/docx',
    'packages/effects/plugins/src/document-preview/xlsx',
    'packages/effects/plugins/src/document-preview/__tests__/operation.test.ts',
    'packages/effects/plugins/src/office/__tests__',
  ];
  for (const target of testTargets) assert.ok(existsSync(resolve(frameworkRoot, target)), `Missing preview test target ${target}`);
  const archive = resolve(runRoot, `shennong-plugins-${PREVIEW_VERSION}.tgz`);
  const receipt = resolve(runRoot, 'artifact.json');
  return [
    { name: 'plugins full typecheck', cwd: frameworkRoot, args: [typeCli, '--noEmit', '-p', resolve(packageRoot, 'tsconfig.json')] },
    { name: 'preview fail-stop negatives', cwd: frameworkRoot, args: ['--test', resolve(packageRoot, 'scripts/verify-document-preview.test.mjs')] },
    { name: 'DOCX XLSX lifecycle and frozen Office tests', cwd: frameworkRoot, args: [testCli, 'run', ...testTargets, '--config', resolve(packageRoot, 'vitest.document-preview.config.ts'), '--maxWorkers=1'] },
    { name: 'plugins aggregate build', cwd: packageRoot, args: [viteCli, 'build'] },
    { name: 'isolated DOCX XLSX and frozen Office build', cwd: packageRoot, args: [resolve(packageRoot, 'scripts/build-document-preview.mjs')] },
    { name: 'preview actual pack', cwd: packageRoot, args: [resolve(packageRoot, 'scripts/verify-office-pack.mjs'), runRoot] },
    { name: 'preview actual public declarations and baseline', cwd: frameworkRoot, args: [resolve(packageRoot, 'scripts/verify-document-preview-artifact.mjs'), archive, baselineRoot, receipt] },
    { name: 'preview same-tar dual-base DOCX XLSX browser', cwd: frameworkRoot, args: [resolve(packageRoot, 'scripts/verify-document-preview-browser.mjs'), receipt, archive] },
  ];
}

export function runPreviewValidation(stages, runStage, onValidated = () => {}) {
  runValidationStages(stages, runStage);
  return onValidated();
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const frameworkRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const runRoot = mkdtempSync(resolve(frameworkRoot, 'node_modules/.preview-gate-'));
  const deliveryOnly = process.argv[3] === '--delivery-only';
  const stages = createPreviewValidationStages({ runRoot, baselineRoot: process.argv[2] && resolve(process.argv[2]) });
  console.log(JSON.stringify({ runRoot, mode: deliveryOnly ? 'diagnostic-delivery-stages-6-8' : 'full-eight-stages' }));
  runPreviewValidation(deliveryOnly ? stages.slice(5) : stages, undefined, () => {
    const receiptPath = resolve(runRoot, 'artifact.json');
    const archivePath = resolve(runRoot, `shennong-plugins-${PREVIEW_VERSION}.tgz`);
    const receipt = verifyPreviewArtifactIdentity(receiptPath, archivePath);
    const browser = JSON.parse(readFileSync(resolve(runRoot, 'browser.json'), 'utf8'));
    assert.equal(browser.status, 'passed');
    assert.equal(browser.sha256, receipt.sha256, 'Browser must verify the same tar');
    assert.deepEqual(browser.formats, ['docx', 'xlsx']);
    assert.deepEqual(browser.report.map((entry) => entry.base), ['/', '/design/']);
    console.log(JSON.stringify({ ...receipt, gate: deliveryOnly ? 'diagnostic-delivery-stages-6-8-passed-not-full-gate' : 'all-eight-stages-passed', published: false, receiptPath }, null, 2));
  });
}
