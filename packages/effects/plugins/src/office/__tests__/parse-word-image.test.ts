// @vitest-environment node
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { parseWordImage } from '../index';
import { createBrowserImageFixture } from './browser-image-fixture';

let fixture: Awaited<ReturnType<typeof createBrowserImageFixture>>;
beforeAll(async () => {
  fixture = await createBrowserImageFixture();
  vi.stubGlobal('createImageBitmap', fixture.decode);
}, 30_000);
afterEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('createImageBitmap', fixture.decode);
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await fixture?.dispose();
}, 30_000);

describe('public parseWordImage', () => {
  it.each(['png', 'jpeg'] as const)(
    'returns real %s dimensions without a display size',
    async (format) => {
      await expect(
        parseWordImage({ bytes: fixture[format], format }),
      ).resolves.toEqual({ widthPx: 3, heightPx: 2, format });
    },
  );
  it.each(['png', 'jpeg'] as const)('rejects truncated %s', async (format) => {
    await expect(
      parseWordImage({ bytes: fixture[format].slice(0, 30), format }),
    ).rejects.toThrow(/image/i);
  });
  it('rejects corrupt PNG pixels even with valid outer headers', async () => {
    const bytes = fixture.png.slice();
    bytes[45] = bytes[45]! ^ 0xff;
    await expect(parseWordImage({ bytes, format: 'png' })).rejects.toThrow(
      /image/i,
    );
  });
  it('rejects complete JPEG markers without decodable pixels', async () => {
    await expect(
      parseWordImage({
        bytes: Uint8Array.from([255, 216, 255, 217]),
        format: 'jpeg',
      }),
    ).rejects.toThrow();
  });
  it('rejects mismatched format and runtime nonbinary input', async () => {
    await expect(
      parseWordImage({ bytes: fixture.png, format: 'jpeg' }),
    ).rejects.toThrow(/image/i);
    // @ts-expect-error Validate consumers crossing an untyped boundary.
    await expect(parseWordImage({ bytes: [], format: 'png' })).rejects.toThrow(
      /bytes/i,
    );
    // @ts-expect-error Only the documented raster formats are supported.
    const invalidFormat = parseWordImage({ bytes: fixture.png, format: 'svg' });
    await expect(invalidFormat).rejects.toThrow(/format/i);
  });
  it('rejects before decoding an already cancelled request', async () => {
    const controller = new AbortController();
    controller.abort();
    const decoder = vi.fn(fixture.decode);
    vi.stubGlobal('createImageBitmap', decoder);
    await expect(
      parseWordImage(
        { bytes: fixture.png, format: 'png' },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(decoder).not.toHaveBeenCalled();
  });
  it('closes a real decoded bitmap and rejects late cancellation', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
      const bitmap = await fixture.decode(blob);
      controller.abort();
      return { ...bitmap, close };
    });
    await expect(
      parseWordImage(
        { bytes: fixture.jpeg, format: 'jpeg' },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(close).toHaveBeenCalledOnce();
  });
  it('snapshots bytes before asynchronous decoding', async () => {
    const bytes = fixture.png.slice();
    const pending = parseWordImage({ bytes, format: 'png' });
    bytes.fill(0);
    await expect(pending).resolves.toEqual({
      widthPx: 3,
      heightPx: 2,
      format: 'png',
    });
  });
  it('rejects cancellation during decoded-resource cleanup before delivery', async () => {
    const controller = new AbortController();
    vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
      const bitmap = await fixture.decode(blob);
      return {
        ...bitmap,
        close() {
          controller.abort();
        },
      };
    });
    await expect(
      parseWordImage(
        { bytes: fixture.png, format: 'png' },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('propagates decoder absence rather than inventing dimensions', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    await expect(
      parseWordImage({ bytes: fixture.png, format: 'png' }),
    ).rejects.toThrow(/decoding/i);
  });
});
