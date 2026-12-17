import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const destination = resolve(process.argv[2]);
const pnpmCli = process.env.npm_execpath;
assert.ok(
  pnpmCli && existsSync(pnpmCli),
  'Run the controlled gate through pnpm run verify:office',
);
assert.match(pnpmCli, /pnpm/i);
execFileSync(
  process.execPath,
  [pnpmCli, 'pack', '--pack-destination', destination],
  { stdio: 'inherit' },
);
