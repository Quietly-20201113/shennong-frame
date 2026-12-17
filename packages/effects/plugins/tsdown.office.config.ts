import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  entry: { index: 'src/office/index.ts' },
  outDir: 'dist/office',
  platform: 'browser',
  format: ['esm'],
  dts: { resolver: 'tsc' },
  deps: { neverBundle: ['docx', 'exceljs', 'fflate', 'xlsx'] },
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
});
