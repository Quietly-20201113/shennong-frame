import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function runValidationStages(stages, runStage = spawnSync) {
  for (const stage of stages) {
    const result = runStage(process.execPath, stage.args, {
      cwd: stage.cwd,
      stdio: 'inherit',
    });
    if (result.error) {
      throw new Error(`${stage.name} could not start`, { cause: result.error });
    }
    if (result.status !== 0) {
      throw new Error(
        `${stage.name} failed (${result.signal ?? result.status})`,
      );
    }
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const frameworkRoot = resolve(packageRoot, '../..');
  const toolchainRoot = process.argv[2] && resolve(process.argv[2]);
  if (!toolchainRoot) {
    throw new Error(
      'Usage: node scripts/verify-utils.mjs <installed-toolchain-directory>',
    );
  }
  const typecheckCli = resolve(
    toolchainRoot,
    'node_modules/vue-tsc/bin/vue-tsc.js',
  );
  const testCli = resolve(toolchainRoot, 'node_modules/vitest/vitest.mjs');
  const buildCli = resolve(packageRoot, 'node_modules/tsdown/dist/run.mjs');
  for (const cli of [typecheckCli, testCli, buildCli]) {
    if (!existsSync(cli)) throw new Error(`Missing validation tool: ${cli}`);
  }
  // 独立子进程的失败不会被 PowerShell 后续命令的成功退出码覆盖。
  runValidationStages([
    {
      name: 'utils full typecheck',
      cwd: toolchainRoot,
      args: [
        typecheckCli,
        '--noEmit',
        '-p',
        resolve(packageRoot, 'tsconfig.json'),
      ],
    },
    {
      name: 'utils helper tests',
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
    { name: 'utils build', cwd: packageRoot, args: [buildCli] },
    {
      name: 'utils isolated decimal build',
      cwd: packageRoot,
      args: [buildCli, '--config', 'tsdown.decimal.config.ts'],
    },
  ]);
}
