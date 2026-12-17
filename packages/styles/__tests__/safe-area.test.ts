import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('safe-area styles', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'packages/styles/src/global/safe-area.scss'),
    'utf8',
  );

  it('defines zero-fallback tokens for all four directions', () => {
    for (const direction of ['top', 'right', 'bottom', 'left']) {
      expect(source).toContain(
        `--sn-safe-area-${direction}: env(safe-area-inset-${direction}, 0px)`,
      );
    }
  });

  it('exposes explicit utilities without globally padding the page', () => {
    expect(source).toContain('.sn-safe-area-padding-inline');
    expect(source).toContain('.sn-safe-area-padding-block');
    expect(source).toContain('.sn-safe-area-padding');
    expect(source).not.toMatch(/(?:html|body)\s*\{[^}]*padding/s);
  });

  it('keeps the emitted stylesheet connected to the package entry', () => {
    const config = readFileSync(
      resolve(process.cwd(), 'packages/styles/tsdown.config.ts'),
      'utf8',
    );

    expect(config).toContain('inject: true');
  });
});
