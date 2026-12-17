import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderQrCodePng } from '../qr-code-export';

const encoder = vi.hoisted(() => ({ toDataURL: vi.fn<(...arguments_: unknown[]) => Promise<string>>() }));
vi.mock('qrcode', async importOriginal => {
  const original = await importOriginal<{ default: typeof import('qrcode') }>();
  vi.spyOn(original.default, 'toDataURL').mockImplementation((...arguments_: unknown[]) => encoder.toDataURL(...arguments_));
  return { default: original.default };
});

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const PNG_URL = `data:image/png;base64,${PNG_BASE64}`;

beforeEach(() => {
  encoder.toDataURL.mockReset().mockResolvedValue(PNG_URL);
});

describe('renderQrCodePng', () => {
  it('uses the declared encoder API, returns PNG bytes and leaves the document unchanged', async () => {
    const bodyBefore = document.body.innerHTML;
    const bytes = await renderQrCodePng(' A1 ');
    expect(encoder.toDataURL).toHaveBeenCalledExactlyOnceWith(' A1 ', {
      color: { dark: '#000000ff', light: '#ffffffff' }, errorCorrectionLevel: 'M', margin: 0, type: 'image/png', width: 160,
    });
    expect(bytes).toEqual(Uint8Array.from(atob(PNG_BASE64), character => character.charCodeAt(0)));
    expect(document.body.innerHTML).toBe(bodyBefore);
  });

  it.each(['L', 'M', 'Q', 'H'] as const)('accepts an explicit size and %s error level without changing defaults', async errorLevel => {
    await renderQrCodePng('A1', { errorLevel, size: 150 });
    expect(encoder.toDataURL).toHaveBeenCalledExactlyOnceWith('A1', {
      color: { dark: '#000000ff', light: '#ffffffff' }, errorCorrectionLevel: errorLevel, margin: 0, type: 'image/png', width: 150,
    });
  });

  it.each(['0', ' '])('encodes the exact non-empty value %j without coercion or trimming', async value => {
    await renderQrCodePng(value);
    expect(encoder.toDataURL).toHaveBeenCalledOnce();
    expect(encoder.toDataURL.mock.calls[0]?.[0]).toBe(value);
  });

  it('encodes an explicit empty Byte segment only when empty input is opted in', async () => {
    const bytes = await renderQrCodePng('', { allowEmpty: true, errorLevel: 'H', size: 150 });
    expect(encoder.toDataURL).toHaveBeenCalledExactlyOnceWith([{ data: new Uint8Array(0), mode: 'byte' }], {
      color: { dark: '#000000ff', light: '#ffffffff' }, errorCorrectionLevel: 'H', margin: 0, type: 'image/png', width: 150,
    });
    expect(bytes).toEqual(Uint8Array.from(atob(PNG_BASE64), character => character.charCodeAt(0)));
  });

  it('preserves empty rejection by default and rejects a truthy non-boolean opt-in', async () => {
    await expect(renderQrCodePng('', { allowEmpty: false })).rejects.toThrow(TypeError);
    // @ts-expect-error Runtime callers cannot opt in with a string.
    await expect(renderQrCodePng('', { allowEmpty: 'true' })).rejects.toThrow(TypeError);
    expect(encoder.toDataURL).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, NaN, Infinity, 4097])('rejects invalid image size %s before encoding', async size => {
    await expect(renderQrCodePng('A1', { size })).rejects.toThrow(RangeError);
    expect(encoder.toDataURL).not.toHaveBeenCalled();
  });

  it('rejects empty or non-string values and unknown error levels before encoding', async () => {
    await expect(renderQrCodePng('')).rejects.toThrow(TypeError);
    // @ts-expect-error Runtime callers must also be rejected without string coercion.
    await expect(renderQrCodePng(123)).rejects.toThrow(TypeError);
    // @ts-expect-error The public error-level union also has a runtime guard.
    await expect(renderQrCodePng('A1', { errorLevel: 'invalid' })).rejects.toThrow(TypeError);
    expect(encoder.toDataURL).not.toHaveBeenCalled();
  });

  it('rejects pre-cancelled work without calling the encoder', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(renderQrCodePng('A1', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(encoder.toDataURL).not.toHaveBeenCalled();
  });

  it('rejects output cancelled while its own encoder call was pending', async () => {
    const controller = new AbortController();
    encoder.toDataURL.mockImplementationOnce(async () => { controller.abort(); return PNG_URL; });
    await expect(renderQrCodePng('A1', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(encoder.toDataURL).toHaveBeenCalledOnce();
  });

  it('does not start encoding when cancelled while loading its public dependency', async () => {
    const controller = new AbortController();
    const pending = renderQrCodePng('A1', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(encoder.toDataURL).not.toHaveBeenCalled();
  });

  it('propagates encoding failures and refuses malformed image output', async () => {
    const failure = new Error('capacity exceeded');
    encoder.toDataURL.mockRejectedValueOnce(failure);
    await expect(renderQrCodePng('A1')).rejects.toBe(failure);
    encoder.toDataURL.mockResolvedValueOnce('data:image/jpeg;base64,AAAA');
    await expect(renderQrCodePng('A1')).rejects.toThrow('did not return a PNG');
    encoder.toDataURL.mockResolvedValueOnce('data:image/png;base64,AAAA');
    await expect(renderQrCodePng('A1')).rejects.toThrow('invalid PNG bytes');
  });

  it('keeps independent concurrent outputs and does not retain mutable caller options', async () => {
    const encodedValues: unknown[] = [];
    encoder.toDataURL.mockImplementation(async value => { encodedValues.push(value); return PNG_URL; });
    const options = { errorLevel: 'L' as const, size: 150 };
    const first = renderQrCodePng('first', options);
    options.size = 300;
    const second = renderQrCodePng('second', { size: 200 });
    const [firstBytes, secondBytes] = await Promise.all([first, second]);
    expect(secondBytes.length).toBe(firstBytes.length);
    expect(encodedValues).toEqual(['first', 'second']);
    expect(encoder.toDataURL.mock.calls.map(call => [call[0], call[1]])).toEqual([
      ['first', { color: { dark: '#000000ff', light: '#ffffffff' }, errorCorrectionLevel: 'L', margin: 0, type: 'image/png', width: 150 }],
      ['second', { color: { dark: '#000000ff', light: '#ffffffff' }, errorCorrectionLevel: 'M', margin: 0, type: 'image/png', width: 200 }],
    ]);
    expect(firstBytes).toEqual(secondBytes);
    expect(firstBytes).not.toBe(secondBytes);
  });
});
