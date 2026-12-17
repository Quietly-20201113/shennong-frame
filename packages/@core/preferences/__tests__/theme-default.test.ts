import type { Preferences } from '../src/types';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PreferenceManager } from '../src/preferences';

type ThemeMode = Preferences['theme']['mode'];
const NAMESPACE = 'theme-default-contract';
const SAVE_DELAY = 150;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

function setSystemTheme(dark: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches: query === '(prefers-color-scheme: dark)' && dark,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  }));
}

describe('theme initialization precedence', () => {
  it.each<{
    cached?: ThemeMode;
    expected: ThemeMode;
    isDark: boolean;
    name: string;
    override?: ThemeMode;
    systemDark: boolean;
  }>([
    { name: 'clean light system', systemDark: false, expected: 'light', isDark: false },
    { name: 'clean dark system', systemDark: true, expected: 'light', isDark: false },
    { name: 'application dark', override: 'dark', systemDark: false, expected: 'dark', isDark: true },
    { name: 'application auto', override: 'auto', systemDark: true, expected: 'auto', isDark: true },
    { name: 'cached dark overrides application light', cached: 'dark', override: 'light', systemDark: false, expected: 'dark', isDark: true },
    { name: 'cached light overrides application dark', cached: 'light', override: 'dark', systemDark: true, expected: 'light', isDark: false },
    { name: 'cached auto follows light system', cached: 'auto', override: 'dark', systemDark: false, expected: 'auto', isDark: false },
    { name: 'cached auto follows dark system', cached: 'auto', override: 'light', systemDark: true, expected: 'auto', isDark: true },
  ])('$name', async ({ cached, override, systemDark, expected, isDark }) => {
    setSystemTheme(systemDark);
    if (cached) {
      localStorage.setItem(`${NAMESPACE}-preferences`, JSON.stringify({ value: { theme: { mode: cached } } }));
    }
    const manager = new PreferenceManager();
    await manager.initPreferences({ namespace: NAMESPACE, overrides: override ? { theme: { mode: override } } : {} });
    expect(manager.getPreferences().theme.mode).toBe(expected);
    expect(document.documentElement.classList.contains('dark')).toBe(isDark);
    expect(JSON.parse(localStorage.getItem(`${NAMESPACE}-preferences`)!).value.theme.mode).toBe(expected);
  });

  it('fills only missing theme mode and preserves cached settings and unrelated storage', async () => {
    setSystemTheme(true);
    localStorage.setItem(`${NAMESPACE}-preferences`, JSON.stringify({ value: { app: { compact: true }, theme: { fontSize: 18 }, sidebar: { collapsed: true } } }));
    localStorage.setItem('unrelated-session-marker', 'unchanged');
    const manager = new PreferenceManager();
    await manager.initPreferences({ namespace: NAMESPACE });
    expect(manager.getPreferences()).toMatchObject({ app: { compact: true }, theme: { mode: 'light', fontSize: 18 }, sidebar: { collapsed: true } });
    expect(localStorage.getItem('unrelated-session-marker')).toBe('unchanged');
  });

  it('keeps a manually selected dark theme after reinitialization', async () => {
    vi.useFakeTimers();
    setSystemTheme(false);
    const manager = new PreferenceManager();
    await manager.initPreferences({ namespace: NAMESPACE });
    manager.updatePreferences({ theme: { mode: 'dark' } });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    const reopened = new PreferenceManager();
    await reopened.initPreferences({ namespace: NAMESPACE, overrides: { theme: { mode: 'light' } } });
    expect(reopened.getPreferences().theme.mode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
