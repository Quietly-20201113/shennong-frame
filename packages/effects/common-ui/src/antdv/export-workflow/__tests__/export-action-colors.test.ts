import { describe, expect, it } from 'vitest';

import { getExportActionContrast, resolveExportActionColors } from '../export-action-colors';

const MIN_CONTRAST = 4.5;
const LIGHT_TOKENS = {
  colorBgContainer: '#ffffff',
  colorBgElevated: '#ffffff',
  colorError: '#ff4d4f',
  colorErrorHover: '#ff7875',
  colorPrimary: '#006be6',
  colorPrimaryHover: '#278df2',
  colorText: 'rgba(0, 0, 0, 0.88)',
  colorTextLightSolid: '#ffffff',
};

describe('export workflow local action colors', () => {
  it('preserves sufficient semantic colors and leaves the token source unchanged', () => {
    const before = { ...LIGHT_TOKENS };
    const colors = resolveExportActionColors(LIGHT_TOKENS);
    expect(colors['--sn-export-action-text']).toBe(LIGHT_TOKENS.colorText);
    expect(colors['--sn-export-action-primary-background']).toBe(LIGHT_TOKENS.colorPrimary);
    expect(colors['--sn-export-action-primary-text']).toBe(LIGHT_TOKENS.colorTextLightSolid);
    expect(LIGHT_TOKENS).toEqual(before);
  });

  it.each([
    LIGHT_TOKENS,
    { ...LIGHT_TOKENS, colorPrimary: '#0d9496', colorPrimaryHover: '#29a3a1' },
    { ...LIGHT_TOKENS, colorBgContainer: '#141414', colorBgElevated: '#1f1f1f', colorPrimary: '#0e8183', colorPrimaryHover: '#279593', colorText: 'rgba(255, 255, 255, 0.85)', colorError: '#dc4446', colorErrorHover: '#e86e6b' },
  ])('keeps every enabled action state readable for the actual theme tokens', (tokens) => {
    const colors = resolveExportActionColors(tokens);
    for (const background of [tokens.colorBgContainer, tokens.colorBgElevated]) {
      for (const key of ['--sn-export-action-text', '--sn-export-action-danger-text', '--sn-export-action-danger-hover-text', '--sn-export-action-focus'] as const) {
        expect(getExportActionContrast(colors[key], background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      }
    }
    for (const key of ['--sn-export-action-primary-background', '--sn-export-action-primary-hover-background'] as const) {
      expect(getExportActionContrast(colors['--sn-export-action-primary-text'], colors[key])).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('darkens an insufficient solid semantic background without substituting another color family', () => {
    const colors = resolveExportActionColors({ ...LIGHT_TOKENS, colorPrimary: 'rgb(0, 170, 170)', colorPrimaryHover: 'rgb(0, 190, 190)' });
    for (const key of ['--sn-export-action-primary-background', '--sn-export-action-primary-hover-background'] as const) {
      const color = colors[key];
      expect(color).toMatch(/^#00([\da-f]{2})\1$/u);
      expect(getExportActionContrast('#ffffff', color)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('composites translucent text against the actual surface when measuring contrast', () => {
    expect(getExportActionContrast('rgba(0, 0, 0, 0)', '#ffffff')).toBe(1);
    expect(getExportActionContrast('rgba(255, 255, 255, 0)', '#141414')).toBe(1);
    expect(getExportActionContrast('#000000', '#ffffff')).toBe(21);
    expect(getExportActionContrast('#ffffff', '#000000')).toBe(21);
  });

  it('rejects an invalid theme color explicitly instead of silently using another color', () => {
    expect(() => resolveExportActionColors({ ...LIGHT_TOKENS, colorPrimary: 'not-a-theme-color' })).toThrow(TypeError);
    expect(() => getExportActionContrast('not-a-theme-color', '#ffffff')).toThrow(TypeError);
  });
});
