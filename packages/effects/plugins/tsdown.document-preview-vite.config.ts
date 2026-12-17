import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  entry: { index: 'src/document-preview/vite/index.ts' },
  outDir: 'dist/document-preview/vite',
  platform: 'node',
  format: ['esm'],
  dts: { resolver: 'tsc' },
  deps: { neverBundle: ['vite'] },
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
});
