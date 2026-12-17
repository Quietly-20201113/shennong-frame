// eslint-disable-next-line no-restricted-imports
import { defineConfig } from '@shennong/vite-config';

export default defineConfig(async () => {
  return {
    library: {
      dts: {
        exclude: ['node_modules/**', 'src/**/__tests__/**', 'src/document-preview/**'],
        processor: 'vue',
      },
    },
    vite: {
      build: {
        lib: {
          entry: {
            antdv: 'src/antdv/index.ts',
            index: 'src/index.ts',
          },
          fileName: (_format, entryName) => `${entryName}.mjs`,
          formats: ['es'],
        },
      },
    },
  };
});
