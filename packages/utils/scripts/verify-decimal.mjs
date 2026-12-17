import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { runValidationStages } from './verify-utils.mjs';
import {
  DECIMAL_VERSION,
  snapshotDecimalSource,
  verifyDecimalArtifactIdentity,
} from './decimal-artifact-identity.mjs';

export function createDecimalValidationStages(options = {}) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../..');
  const toolchainRoot = options.toolchainRoot ?? frameworkRoot;
  const runRoot =
    options.runRoot ??
    resolve(frameworkRoot, 'node_modules/.decimal-gate-tests');
  const rollbackTar =
    options.rollbackTar ??
    resolve(
      frameworkRoot,
      'docker/verdaccio/storage/@shennong/utils/utils-5.8.1-csv.20261008.1.tgz',
    );
  const typeCli = resolve(toolchainRoot, 'node_modules/vue-tsc/bin/vue-tsc.js');
  const testCli = resolve(toolchainRoot, 'node_modules/vitest/vitest.mjs');
  const buildCli = resolve(packageRoot, 'node_modules/tsdown/dist/run.mjs');
  for (const cli of [typeCli, testCli, buildCli])
    assert.ok(existsSync(cli), 'Missing validation tool: ' + cli);
  const archivePath = resolve(
    runRoot,
    'shennong-utils-' + DECIMAL_VERSION + '.tgz',
  );
  const receiptPath = resolve(runRoot, 'artifact.json');
  return [
    {
      name: 'utils full typecheck',
      cwd: toolchainRoot,
      args: [typeCli, '--noEmit', '-p', resolve(packageRoot, 'tsconfig.json')],
    },
    {
      name: 'decimal fail-stop tests',
      cwd: frameworkRoot,
      args: [
        '--test',
        resolve(packageRoot, 'scripts/verify-utils.test.mjs'),
        resolve(packageRoot, 'scripts/verify-decimal.test.mjs'),
        resolve(packageRoot, 'scripts/decimal-artifact-identity.test.mjs'),
      ],
    },
    {
      name: 'all helper and decimal tests',
      cwd: frameworkRoot,
      args: [
        testCli,
        'run',
        'packages/utils/src/helpers/__tests__',
        'packages/utils/src/decimal/__tests__',
        '--config',
        resolve(frameworkRoot, 'vitest.config.ts'),
        '--maxWorkers=1',
      ],
    },
    { name: 'utils root build', cwd: packageRoot, args: [buildCli] },
    {
      name: 'isolated decimal build',
      cwd: packageRoot,
      args: [buildCli, '--config', 'tsdown.decimal.config.ts'],
    },
    {
      name: 'decimal actual pack',
      cwd: packageRoot,
      args: [resolve(packageRoot, 'scripts/verify-decimal-pack.mjs'), runRoot],
    },
    {
      name: 'decimal actual artifact and declarations',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-decimal-artifact.mjs'),
        archivePath,
        rollbackTar,
        receiptPath,
      ],
    },
    {
      name: 'decimal same-tar ES2015 browser',
      cwd: frameworkRoot,
      args: [
        resolve(packageRoot, 'scripts/verify-decimal-browser.mjs'),
        receiptPath,
        archivePath,
      ],
    },
  ];
}

export function runDecimalValidation(stages, runStage, onValidated = () => {}) {
  assert.equal(stages.length, 8);
  runValidationStages(stages, runStage);
  return onValidated();
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const runRoot = mkdtempSync(
    resolve(packageRoot, '../../node_modules/.decimal-gate-'),
  );
  const before = snapshotDecimalSource(packageRoot);
  const stages = createDecimalValidationStages({
    runRoot,
    toolchainRoot: process.argv[2] && resolve(process.argv[2]),
    rollbackTar: process.argv[3] && resolve(process.argv[3]),
  });
  const stageResults = [];
  const runStage = (executable, args, options) => {
    const stage = stages[stageResults.length];
    const startedAt = new Date().toISOString();
    const started = performance.now();
    const result = spawnSync(executable, args, {
      ...options,
      stdio: 'pipe',
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    const logPath = resolve(
      runRoot,
      'stage-' + (stageResults.length + 1) + '.log',
    );
    writeFileSync(logPath, (result.stdout ?? '') + (result.stderr ?? ''), {
      flag: 'wx',
    });
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    stageResults.push({
      name: stage.name,
      startedAt,
      endedAt: new Date().toISOString(),
      elapsedMs: performance.now() - started,
      status: result.status,
      signal: result.signal,
      error: result.error?.message,
      logPath,
    });
    writeFileSync(
      resolve(runRoot, 'stages.json'),
      JSON.stringify(stageResults, null, 2),
    );
    return result;
  };
  runDecimalValidation(stages, runStage, () => {
    assert.deepEqual(
      snapshotDecimalSource(packageRoot),
      before,
      'Source changed during validation',
    );
    const receiptPath = resolve(runRoot, 'artifact.json');
    const receipt = verifyDecimalArtifactIdentity(
      receiptPath,
      resolve(runRoot, 'shennong-utils-' + DECIMAL_VERSION + '.tgz'),
    );
    const output = {
      ...receipt,
      gate: 'all-eight-stages-passed',
      published: false,
      receiptPath,
      sourceHashes: before,
      stageResults,
    };
    writeFileSync(
      resolve(runRoot, 'gate.json'),
      JSON.stringify(output, null, 2),
      { flag: 'wx' },
    );
    console.log(JSON.stringify(output, null, 2));
  });
}
