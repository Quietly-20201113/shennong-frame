import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cli = resolve(packageRoot, 'node_modules/tsdown/dist/run.mjs');
runValidationStages([
  ...['tsdown.office.config.ts', 'tsdown.document-preview.config.ts'].map((config) => ({
    name: `isolated ${config}`, cwd: packageRoot, args: [cli, '--config', config],
  })),
]);
