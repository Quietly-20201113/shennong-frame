import type { Ref } from 'vue';

import { nextTick } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useIsMobile } from '../../composables/src/use-is-mobile';
import { PreferenceManager } from '../src/preferences';

const breakpointState = vi.hoisted(
  () =>
    ({
      isMobile: undefined,
      smaller: vi.fn(),
    }) as {
      isMobile: Ref<boolean> | undefined;
      smaller: ReturnType<typeof vi.fn>;
    },
);

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>();
  const { ref } = await import('vue');

  breakpointState.isMobile = ref(false);
  breakpointState.smaller.mockImplementation((name: string) => {
    if (name !== 'md') {
      throw new Error('Mobile contracts must use the Tailwind md breakpoint');
    }
    return breakpointState.isMobile;
  });

  return {
    ...actual,
    useBreakpoints: vi.fn(() => ({
      smaller: breakpointState.smaller,
    })),
  };
});

describe('mobile breakpoint consistency', () => {
  beforeEach(() => {
    if (!breakpointState.isMobile) {
      throw new Error('Breakpoint mock was not initialized');
    }
    breakpointState.isMobile.value = false;
    breakpointState.smaller.mockClear();
    localStorage.clear();
  });

  it('keeps the public hook and preferences synchronized at runtime', async () => {
    const manager = new PreferenceManager();
    const publicMobile = useIsMobile().isMobile;

    await manager.initPreferences({
      namespace: 'mobile-contract',
    });

    expect(publicMobile.value).toBe(false);
    expect(manager.getPreferences().app.isMobile).toBe(false);

    breakpointState.isMobile!.value = true;
    await nextTick();

    expect(publicMobile.value).toBe(true);
    expect(manager.getPreferences().app.isMobile).toBe(true);

    breakpointState.isMobile!.value = false;
    await nextTick();

    expect(publicMobile.value).toBe(false);
    expect(manager.getPreferences().app.isMobile).toBe(false);
    expect(breakpointState.smaller).toHaveBeenCalledWith('md');
  });
});
