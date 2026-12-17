import { defineConfig } from '@shennong/vite-config';

export default defineConfig(async () => ({
  library: {
    dts: { processor: 'vue', entryRoot: 'src/form-layout', outDir: 'dist/form-layout',
      include: ['src/form-layout/**/*.ts', 'src/form-layout/**/*.vue'], exclude: ['src/form-layout/**/__tests__/**'] },
  },
  vite: { build: {
    outDir: 'dist/form-layout', emptyOutDir: true,
    lib: { entry: 'src/form-layout/index.ts', formats: ['es'], fileName: () => 'index.mjs', cssFileName: 'style' },
  } },
}));
