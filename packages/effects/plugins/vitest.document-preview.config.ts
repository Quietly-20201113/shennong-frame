import { defineConfig, mergeConfig } from 'vitest/config';
import frameworkConfig from '../../../vitest.config';

export default mergeConfig(frameworkConfig, defineConfig({
  plugins: [{
    name: 'document-preview-test-assets-only',
    resolveId(id) { if (id === 'virtual:shennong-document-preview-assets') return id; },
    load(id) { if (id === 'virtual:shennong-document-preview-assets') return 'export const assets = {};'; },
  }],
}));
