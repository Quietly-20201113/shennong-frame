import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COMMON_UI_PREVIEW_VERSION } from './document-preview-artifact-identity.mjs';

export function runPreviewStages(stages, runStage = spawnSync, record = () => {}) {
  for (const [index, stage] of stages.entries()) {
    const result = runStage(process.execPath, stage.args, { cwd: stage.cwd, stdio: 'inherit' });
    const status = !result.error && result.status === 0 && !result.signal ? 'passed' : 'failed';
    record({ stage: stage.number ?? index + 1, name: stage.name, status, exitCode: result.status, signal: result.signal ?? null });
    if (status !== 'passed') throw new Error(`${stage.name} failed (${result.signal ?? result.status})`, { cause: result.error });
  }
}
export function createCommonUiPreviewStages(options) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../../..');
  const script = (name) => resolve(packageRoot, 'scripts', name);
  const receipt = resolve(options.runRoot, 'common-ui-artifact.json');
  const archive = resolve(options.runRoot, `shennong-common-ui-${COMMON_UI_PREVIEW_VERSION}.tgz`);
  const args = (values) => values.map((value) => value ?? '');
  return [
    { name: 'common-ui full types', cwd: frameworkRoot, args: [resolve(frameworkRoot, 'node_modules/vue-tsc/bin/vue-tsc.js'), '--noEmit', '-p', resolve(packageRoot, 'tsconfig.json')] },
    { name: 'fail-stop and artifact gate negatives', cwd: packageRoot, args: ['--test', script('verify-document-preview.test.mjs'), script('document-preview-gates.test.mjs'), script('document-preview-artifact.test.mjs'), script('document-preview-consumer/fixtures.test.mjs'), script('document-preview-console.test.mjs'), script('document-preview-review.test.mjs'), script('document-preview-consumer/theme.test.mjs')] },
    { name: 'frozen common-ui preview functions', cwd: frameworkRoot, args: [resolve(frameworkRoot, 'node_modules/vitest/vitest.mjs'), 'run', 'packages/effects/common-ui/src/document-preview/__tests__', '--maxWorkers=1', '--no-file-parallelism'] },
    { name: 'independent build and unchanged old artifacts', cwd: packageRoot, args: [resolve(frameworkRoot, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'vite.document-preview.config.ts'] },
    { name: 'actual common-ui pack', cwd: packageRoot, args: args([script('document-preview-pack.mjs'), options.runRoot, options.pnpmCli]) },
    { name: 'actual tar declarations and frozen baseline SHA', cwd: packageRoot, args: [script('document-preview-artifact.mjs'), archive, options.baselineRoot, options.toolchainRoot, receipt] },
    { name: 'joint same-tar true-engine browser', cwd: packageRoot, args: args([script('document-preview-joint-browser.mjs'), receipt, archive, options.pluginsReceipt, options.pluginsTar, options.toolchainRoot]) },
    { name: 'independent same-tar review receipt', cwd: packageRoot, args: args([script('document-preview-review.mjs'), receipt, archive, options.pluginsReceipt, options.pluginsTar, options.reviewReceipt, options.jointReceipt]) },
  ].map((stage, index) => ({ ...stage, number: index + 1 }));
}
export function selectPreviewStages(stages, from, through, prior) {
  assert(Number.isSafeInteger(from) && Number.isSafeInteger(through) && from >= 1 && from <= through && through <= 8, 'Invalid bounded stage range');
  if (from > 1) {
    assert(prior && prior.status === 'partial' && prior.through === from - 1, 'Resume requires the immediately preceding partial checkpoint, never a failed checkpoint');
    assert.deepEqual(prior.history.map((entry) => [entry.stage, entry.status]), Array.from({ length: from - 1 }, (_, index) => [index + 1, 'passed']), 'Missing or failed prior stage');
  } else assert(!prior, 'Do not rebuild or overwrite an existing checkpoint');
  return stages.slice(from - 1, through);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const flags = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, values) => index % 2 === 0 ? [...pairs, [value.replace(/^--/, ''), values[index + 1]]] : pairs, []));
  assert(flags.baseline && flags.toolchain, 'Require --baseline <installed common-ui> --toolchain <installed consumer>');
  const frameworkRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const runRoot = flags.resume ? resolve(flags.resume) : mkdtempSync(resolve(frameworkRoot, 'node_modules/.common-ui-preview-gate-'));
  const prior = flags.resume ? JSON.parse(readFileSync(resolve(runRoot, 'stages.json'), 'utf8')) : undefined;
  const from = Number(flags.from ?? (prior ? prior.through + 1 : 1));
  const through = Number(flags.through ?? 8);
  assert(Number.isSafeInteger(through) && through >= 1 && through <= 8);
  const stages = createCommonUiPreviewStages({ runRoot, baselineRoot: resolve(flags.baseline), toolchainRoot: resolve(flags.toolchain), pnpmCli: flags['pnpm-cli'], pluginsReceipt: flags['plugins-receipt'], pluginsTar: flags['plugins-tar'], reviewReceipt: flags['review-receipt'], jointReceipt: flags['joint-receipt'] });
  const selected = selectPreviewStages(stages, from, through, prior);
  if (prior) {
    assert.equal(prior.runRoot, runRoot);
    assert.equal(prior.baselineRoot, resolve(flags.baseline));
    assert.equal(prior.toolchainRoot, resolve(flags.toolchain));
  }
  for (const stage of selected) assert(existsSync(stage.args[0] === '--test' ? stage.args[1] : stage.args[0]), `Missing gate tool ${stage.name}`);
  const history = [...prior?.history ?? []];
  const attemptPath = resolve(runRoot, `attempt-${randomUUID()}.json`);
  const persist = (status, error) => {
    const snapshot = { status, through, runRoot, baselineRoot: resolve(flags.baseline), toolchainRoot: resolve(flags.toolchain), history, error, published: false };
    writeFileSync(attemptPath, JSON.stringify(snapshot, null, 2));
    writeFileSync(resolve(runRoot, 'stages.json'), JSON.stringify(snapshot, null, 2));
  };
  try {
    runPreviewStages(selected, undefined, (result) => {
      history.push(result);
      persist('running');
    });
    persist(through === 8 ? 'passed' : 'partial');
  } catch (cause) {
    persist('failed', String(cause));
    throw cause;
  }
  console.log(readFileSync(resolve(runRoot, 'stages.json'), 'utf8'));
}

