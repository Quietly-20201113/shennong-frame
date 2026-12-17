import { fileURLToPath } from 'node:url';

// Use existing workspace browser-test tooling; no published dependency added.
// eslint-disable-next-line n/no-extraneous-import
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  root: fileURLToPath(new URL('./', import.meta.url)),
  plugins: [vue()],
  resolve: {
    alias: {
      '@shennong/common-ui/antdv': fileURLToPath(
        new URL('../../dist/antdv.mjs', import.meta.url),
      ),
    },
  },
  build: {
    outDir: fileURLToPath(
      new URL(
        '../../../../../.local-packages/readonly-detail-browser',
        import.meta.url,
      ),
    ),
    emptyOutDir: true,
  },
});
