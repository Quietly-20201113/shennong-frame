import { TinyColor } from '@shennong-core/shared/color';

const MIN_TEXT_CONTRAST = 4.5;
const CONTRAST_OFFSET = 0.05;
const COLOR_SEARCH_STEPS = 20;
const DARKEST_COLOR = '#000000';
const LIGHTEST_COLOR = '#ffffff';

interface ExportActionTokens {
  colorBgContainer: string;
  colorBgElevated: string;
  colorError: string;
  colorErrorHover: string;
  colorPrimary: string;
  colorPrimaryHover: string;
  colorText: string;
  colorTextLightSolid: string;
}

function readColor(value: string) {
  const color = new TinyColor(value);
  if (!color.isValid) throw new TypeError('Invalid export action theme color');
  return color;
}

function compositeColor(foreground: TinyColor, background: TinyColor) {
  const front = foreground.toRgb();
  const back = background.toRgb();
  return new TinyColor({
    r: front.r * front.a + back.r * (1 - front.a),
    g: front.g * front.a + back.g * (1 - front.a),
    b: front.b * front.a + back.b * (1 - front.a),
  });
}

export function getExportActionContrast(foreground: string, background: string) {
  const surface = compositeColor(readColor(background), readColor(LIGHTEST_COLOR));
  const text = compositeColor(readColor(foreground), surface);
  const textLuminance = text.getLuminance();
  const surfaceLuminance = surface.getLuminance();
  return (Math.max(textLuminance, surfaceLuminance) + CONTRAST_OFFSET) /
    (Math.min(textLuminance, surfaceLuminance) + CONTRAST_OFFSET);
}

function mixColor(source: TinyColor, target: TinyColor, amount: number) {
  const from = source.toRgb();
  const to = target.toRgb();
  return new TinyColor({
    r: Math.round(from.r + (to.r - from.r) * amount),
    g: Math.round(from.g + (to.g - from.g) * amount),
    b: Math.round(from.b + (to.b - from.b) * amount),
  }).toHexString();
}

function adjustColor(source: string, target: string, getContrast: (color: string) => number) {
  if (getContrast(source) >= MIN_TEXT_CONTRAST) return source;
  const original = readColor(source);
  const endpoint = readColor(target);
  let low = 0;
  let high = 1;
  let result = target;
  for (let step = 0; step < COLOR_SEARCH_STEPS; step += 1) {
    const amount = (low + high) / 2;
    const candidate = mixColor(original, endpoint, amount);
    if (getContrast(candidate) >= MIN_TEXT_CONTRAST) {
      result = candidate;
      high = amount;
    } else low = amount;
  }
  return result;
}

function resolveTextColor(source: string, surfaces: string[]) {
  const getContrast = (color: string) => Math.min(...surfaces.map(surface => getExportActionContrast(color, surface)));
  const target = getContrast(DARKEST_COLOR) >= getContrast(LIGHTEST_COLOR) ? DARKEST_COLOR : LIGHTEST_COLOR;
  return adjustColor(source, target, getContrast);
}

function resolveSolidBackground(source: string, text: string, surface: string) {
  const opaque = readColor(source).getAlpha() === 1
    ? source : compositeColor(readColor(source), readColor(surface)).toHexString();
  return adjustColor(opaque, DARKEST_COLOR, background => getExportActionContrast(text, background));
}

export function resolveExportActionColors(tokens: ExportActionTokens) {
  const surfaces = [tokens.colorBgContainer, tokens.colorBgElevated];
  // RGB mixing keeps each semantic color family; only insufficient colors move toward an endpoint.
  return {
    '--sn-export-action-text': resolveTextColor(tokens.colorText, surfaces),
    '--sn-export-action-primary-text': tokens.colorTextLightSolid,
    '--sn-export-action-primary-background': resolveSolidBackground(tokens.colorPrimary, tokens.colorTextLightSolid, tokens.colorBgElevated),
    '--sn-export-action-primary-hover-background': resolveSolidBackground(tokens.colorPrimaryHover, tokens.colorTextLightSolid, tokens.colorBgElevated),
    '--sn-export-action-danger-text': resolveTextColor(tokens.colorError, surfaces),
    '--sn-export-action-danger-hover-text': resolveTextColor(tokens.colorErrorHover, surfaces),
    '--sn-export-action-focus': resolveTextColor(tokens.colorPrimary, surfaces),
  };
}
