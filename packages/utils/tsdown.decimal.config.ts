import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: false,
  entry: { 'decimal/index': 'src/decimal/index.ts' },
  format: ['esm'],
  dts: { resolver: 'tsc' },
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
});
