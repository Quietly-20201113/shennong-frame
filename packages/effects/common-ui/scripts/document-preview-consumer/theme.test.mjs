import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textContrast } from './theme.mjs';

test('opaque black and white have a finite contrast of 21 in either order', () => {
  assert.equal(textContrast('rgb(0, 0, 0)', 'rgb(255, 255, 255)'), 21);
  assert.equal(textContrast('rgb(255, 255, 255)', 'rgb(0, 0, 0)'), 21);
});
test('identical opaque colors have a contrast of 1', () => {
  assert.equal(textContrast('rgb(20, 20, 20)', 'rgb(20, 20, 20)'), 1);
});
test('explicit opaque RGBA background equals its RGB representation', () => {
  assert.equal(textContrast('rgba(0, 0, 0, 1)', 'rgba(255, 255, 255, 1)'), 21);
});
test('half-transparent black is composed over white before RGB luminance', () => {
  const contrast = textContrast('rgba(0, 0, 0, 0.5)', 'rgb(255, 255, 255)');
  assert(Number.isFinite(contrast));
  assert(Math.abs(contrast - 3.976653024912438) < 1e-12);
  assert.equal(contrast, textContrast('rgb(127.5, 127.5, 127.5)', 'rgb(255, 255, 255)'));
});
test('fully transparent foreground contributes no RGB and has contrast 1', () => {
  assert.equal(textContrast('rgba(255, 0, 200, 0)', 'rgb(20, 20, 20)'), 1);
});
for (const [name, foreground, background] of [
  ['light', 'rgba(0, 0, 0, 0.88)', 'rgb(255, 255, 255)'],
  ['dark', 'rgba(255, 255, 255, 0.85)', 'rgb(20, 20, 20)'],
]) {
  test(`actual ${name} provider colors are finite and satisfy the original 4.5 threshold`, () => {
    const contrast = textContrast(foreground, background);
    assert(Number.isFinite(contrast));
    assert(contrast >= 4.5);
  });
}
test('translucent and transparent backgrounds remain rejected', () => {
  for (const alpha of [0, 0.5]) {
    assert.throws(() => textContrast('rgb(0, 0, 0)', `rgba(255, 255, 255, ${alpha})`), /Cell background must be opaque/);
  }
});
