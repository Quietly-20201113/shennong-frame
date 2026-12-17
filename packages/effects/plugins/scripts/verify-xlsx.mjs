import { existsSync, mkdtempSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';
import {
  XLSX_VERSION,
  verifyXlsxArtifactIdentity,
} from './xlsx-artifact-identity.mjs';

export function createXlsxValidationStages(options = {}) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../../..');
  const typeCli = resolve(frameworkRoot, 'node_modules/vue-tsc/bin/vue-tsc.js');
  const testCli = resolve(frameworkRoot, 'node_modules/vitest/vitest.mjs');
  const viteCli = resolve(packageRoot, 'node_modules/vite/bin/vite.js');
  const buildCli = resolve(packageRoot, 'node_modules/tsdown/dist/run.mjs');
  const runRoot =
    options.runRoot ?? resolve(frameworkRoot, 'node_modules/.xlsx-gate-tests');
  const legacyRoot =
    options.legacyRoot ??
    resolve(
      frameworkRoot,
      '../../shennong-erp-admin/node_modules/@shennong/plugins',
    );
  const archivePath = resolve(runRoot, `shennong-plugins-${XLSX_VERSION}.tgz`);
  const receiptPath = resolve(runRoot, 'artifact.json');
  for (const cli of [typeCli, testCli, viteCli, buildCli])
    if (!existsSync(cli))
      throw new Error(`Missing Office validation tool: ${cli}`);
  return [
    {
      name: 'plugins full typecheck',
      cwd: frameworkRoot,
      args: [typeCli, '--noEmit', '-p', resolve(packageRoot, 'tsconfig.json')],
    },
    {
      name: 'XLSX fail-stop tests',
      cwd: frameworkRoot,
      args: ['--test', resolve(packageRoot, 'scripts/verify-xlsx.test.mjs')],
    },
    {
      name: 'XLSX and frozen Word tests',
      cwd: frameworkRoot,
      args: [
        testCli,
        'run',
        'packages/effects/plugins/src/office/__tests__',
        '--maxWorkers=1',
      ],
    },
    {
      name: 'plugins aggregate build',
      cwd: packageRoot,
      args: [viteCli, 'build'],
    },
    {
      name: 'Office isolated build',
      cwd: packageRoot,
      args: [buildCli, '--config', 'tsdown.office.config.ts'],
    },
    {
      name: 'XLSX actual pack',
      cwd: packageRoot,
      args: [resolve(packageRoot, 'scripts/verify-office-pack.mjs'), runRoot],
    },
    {
      name: 'XLSX artifact and public declarations',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-xlsx-artifact.mjs'),
        archivePath,
        legacyRoot,
        receiptPath,
      ],
    },
    {
      name: 'XLSX and Word same-tar browser',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-xlsx-browser.mjs'),
        receiptPath,
        archivePath,
      ],
    },
  ];
}

// A publication continuation must never be reached by a partially successful chain.
export function runXlsxValidation(stages, runStage, onValidated = () => {}) {
  runValidationStages(stages, runStage);
  return onValidated();
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const frameworkRoot = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../..',
  );
  const runRoot = mkdtempSync(
    resolve(frameworkRoot, 'node_modules/.xlsx-gate-'),
  );
  const stages = createXlsxValidationStages({
    runRoot,
    legacyRoot: process.argv[2] && resolve(process.argv[2]),
  });
  runXlsxValidation(stages, undefined, () => {
    const receiptPath = resolve(runRoot, 'artifact.json');
    const archivePath = resolve(
      runRoot,
      `shennong-plugins-${XLSX_VERSION}.tgz`,
    );
    const receipt = verifyXlsxArtifactIdentity(receiptPath, archivePath);
    console.log(
      JSON.stringify(
        {
          ...receipt,
          gate: 'all-eight-stages-passed',
          published: false,
          receiptPath,
        },
        null,
        2,
      ),
    );
  });
}
