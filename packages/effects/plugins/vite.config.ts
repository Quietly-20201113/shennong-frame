// eslint-disable-next-line no-restricted-imports
import { defineConfig } from '@shennong/vite-config';

export default defineConfig(async () => {
  return {
    library: {
      dts: {
        processor: 'vue',
        exclude: ['node_modules/**', 'src/**/__tests__/**', 'src/office/**', 'src/document-preview/**', 'src/maps/**'],
        afterDiagnostic(diagnostics) {
          if (diagnostics.length > 0)
            throw new Error(
              'Plugin declaration diagnostics must be resolved before packaging',
            );
        },
      },
    },
    vite: {
      plugins: [
        {
          name: 'plugins-preserve-legacy-css-loading',
          apply: 'build',
          enforce: 'post',
          generateBundle(_options, bundle) {
            const entry = bundle['index.mjs'];
            if (entry?.type === 'chunk') {
              // Installed 5.7.1 loads CSS explicitly; this optional extension must not change that contract.
              entry.code = entry.code.replace(
                /^import '\.\/plugins\.css';\n/,
                '',
              );
            }
          },
        },
      ],
    },
  };
});
