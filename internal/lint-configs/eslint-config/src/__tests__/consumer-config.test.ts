import { describe, expect, it } from 'vitest';

import { typescript } from '../configs/typescript';
import { vue } from '../configs/vue';

describe('typescript config', () => {
  it('uses the consumer TypeScript project service', async () => {
    const [config] = await typescript();
    const parserOptions = config?.languageOptions?.parserOptions;

    expect(parserOptions).toMatchObject({
      projectService: true,
    });
    expect(parserOptions).not.toHaveProperty('project');
  }, 15_000);

  it('registers TypeScript ESLint rules for Vue files', async () => {
    const configs = await vue();
    const vueConfig = configs.find(
      (config) => config.plugins?.['@typescript-eslint'],
    );

    expect(vueConfig?.files).toContain('**/*.vue');
  }, 15_000);
});
