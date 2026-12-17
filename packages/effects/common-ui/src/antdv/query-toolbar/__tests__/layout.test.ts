import { describe, expect, it } from 'vitest';

import { shouldUseCompactActions } from '../layout';

describe('query toolbar action width', () => {
  it.each([
    [600, 400, false],
    [400, 400, false],
    [399.5, 400, true],
    [320, 500, true],
  ])('compares complete group %s against container %s', (container, actions, compact) => {
    expect(shouldUseCompactActions(container, actions, true)).toBe(compact);
  });

  it('requires an explicitly supplied compact group', () => {
    expect(shouldUseCompactActions(180, 500, false)).toBe(false);
  });

  it.each([
    [0, 400],
    [-1, 400],
    [400, 0],
    [400, -1],
    [Number.NaN, 400],
    [400, Number.NaN],
    [Number.POSITIVE_INFINITY, 400],
    [400, Number.POSITIVE_INFINITY],
  ])('does not switch with unmeasured or invalid widths %s/%s', (container, actions) => {
    expect(shouldUseCompactActions(container, actions, true)).toBe(false);
  });
});
