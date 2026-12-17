import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const destination = process.argv[2];
const cli = process.argv[3] ?? process.env.npm_execpath;
assert(destination && cli && existsSync(cli) && /pnpm/i.test(cli), 'Require a real pnpm CLI and unique pack destination');
execFileSync(process.execPath, [resolve(cli), 'pack', '--pack-destination', resolve(destination)], { stdio: 'inherit' });

