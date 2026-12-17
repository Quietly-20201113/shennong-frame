import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { defineConfig } from '@shennong/vite-config';

const oldArtifacts = ['dist/index.mjs', 'dist/antdv.mjs', 'dist/common-ui.css', 'dist/src/index.d.ts', 'dist/src/antdv/index.d.ts'];
const hashes = new Map<string, string>();
async function hashFile(path: string) { return createHash('sha256').update(await readFile(path)).digest('hex'); }

export default defineConfig(async () => ({
  library: {
    dts: {
      processor: 'vue',
      entryRoot: 'src/document-preview',
      outDir: 'dist/document-preview',
      include: ['src/document-preview/**/*.ts', 'src/document-preview/**/*.vue'],
      exclude: ['src/document-preview/**/__tests__/**'],
    },
  },
  vite: {
    build: {
      outDir: 'dist/document-preview',
      emptyOutDir: true,
      lib: { entry: 'src/document-preview/index.ts', fileName: () => 'index.mjs', cssFileName: 'style', formats: ['es'] },
    },
    plugins: [{
      name: 'shennong:document-preview-old-artifact-identity',
      async buildStart() {
        for (const path of oldArtifacts) hashes.set(path, await hashFile(path));
      },
      async closeBundle() {
        for (const path of oldArtifacts) if (hashes.get(path) !== await hashFile(path)) throw new Error(`Preview build changed old artifact: ${path}`);
      },
    }],
  },
}));
