import { ref } from 'vue';

import { breakpointsTailwind, useBreakpoints } from '@vueuse/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useIsMobile } from '../src/use-is-mobile';

vi.mock('@vueuse/core', () => ({
  breakpointsTailwind: {
    md: 768,
  },
  useBreakpoints: vi.fn(),
}));

describe('useIsMobile', () => {
  const isSmallerThanMd = ref(false);
  const smaller = vi.fn(() => isSmallerThanMd);

  beforeEach(() => {
    isSmallerThanMd.value = false;
    smaller.mockClear();
    vi.mocked(useBreakpoints).mockReturnValue({
      smaller,
    } as unknown as ReturnType<typeof useBreakpoints>);
  });

  it('uses the Tailwind md breakpoint and remains reactive', () => {
    const { isMobile } = useIsMobile();

    expect(useBreakpoints).toHaveBeenCalledWith(breakpointsTailwind);
    expect(smaller).toHaveBeenCalledWith('md');
    expect(isMobile.value).toBe(false);

    isSmallerThanMd.value = true;
    expect(isMobile.value).toBe(true);

    isSmallerThanMd.value = false;
    expect(isMobile.value).toBe(false);
  });
});
