import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  entry: {
    'docx/index': 'src/document-preview/docx/index.ts',
    'xlsx/index': 'src/document-preview/xlsx/index.ts',
  },
  outDir: 'dist/document-preview',
  platform: 'browser',
  format: ['esm'],
  dts: { resolver: 'tsc' },
  deps: { neverBundle: ['docx-preview', 'dompurify', 'css-tree', 'exceljs', 'fflate'] },
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
});
