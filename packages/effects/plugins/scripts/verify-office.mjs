import { existsSync, mkdtempSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';
import {
  OFFICE_VERSION,
  verifyOfficeArtifactIdentity,
} from './office-artifact-identity.mjs';

export function createOfficeValidationStages(options = {}) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../../..');
  const typeCli = resolve(frameworkRoot, 'node_modules/vue-tsc/bin/vue-tsc.js');
  const testCli = resolve(frameworkRoot, 'node_modules/vitest/vitest.mjs');
  const viteCli = resolve(packageRoot, 'node_modules/vite/bin/vite.js');
  const buildCli = resolve(packageRoot, 'node_modules/tsdown/dist/run.mjs');
  const runRoot =
    options.runRoot ??
    resolve(frameworkRoot, 'node_modules/.office-gate-tests');
  const legacyRoot =
    options.legacyRoot ??
    resolve(
      frameworkRoot,
      '../../shennong-erp-admin/node_modules/@shennong/plugins',
    );
  const archivePath = resolve(
    runRoot,
    `shennong-plugins-${OFFICE_VERSION}.tgz`,
  );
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
      name: 'Office fail-stop tests',
      cwd: frameworkRoot,
      args: ['--test', resolve(packageRoot, 'scripts/verify-office.test.mjs')],
    },
    {
      name: 'Office OOXML tests',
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
      name: 'Office actual pack',
      cwd: packageRoot,
      args: [resolve(packageRoot, 'scripts/verify-office-pack.mjs'), runRoot],
    },
    {
      name: 'Office artifact and public declarations',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-office-artifact.mjs'),
        archivePath,
        legacyRoot,
        receiptPath,
      ],
    },
    {
      name: 'Office same-tar browser',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-office-browser.mjs'),
        receiptPath,
        archivePath,
      ],
    },
  ];
}

// A publication continuation must never be reached by a partially successful chain.
export function runOfficeValidation(stages, runStage, onValidated = () => {}) {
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
    resolve(frameworkRoot, 'node_modules/.office-gate-'),
  );
  const stages = createOfficeValidationStages({
    runRoot,
    legacyRoot: process.argv[2] && resolve(process.argv[2]),
  });
  runOfficeValidation(stages, undefined, () => {
    const receiptPath = resolve(runRoot, 'artifact.json');
    const archivePath = resolve(
      runRoot,
      `shennong-plugins-${OFFICE_VERSION}.tgz`,
    );
    const receipt = verifyOfficeArtifactIdentity(receiptPath, archivePath);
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
