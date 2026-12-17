import { webcrypto, createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreviewOperation } from '../../operation';
import { createPdfBinaryDataFactory } from '../binary-assets';

const bytes = new Uint8Array([1, 2, 3]);
const assets = {
  cMapUrl: '/controlled/cmaps/', standardFontDataUrl: '/controlled/standard_fonts/', wasmUrl: '/controlled/wasm/',
  files: [{ path: 'standard_fonts/font.pfb', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }],
};
afterEach(() => vi.unstubAllGlobals());

function start(fetcher: typeof fetch, filename = 'font.pfb') {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', fetcher);
  const fail = vi.fn();
  const operation = createPreviewOperation(new AbortController().signal, async (context) => {
    const Factory = createPdfBinaryDataFactory(assets, context, fail);
    const value = await new Factory().fetch({ kind: 'standardFontDataUrl', filename });
    return { value, dispose: context.dispose };
  });
  return { operation, fail };
}

describe('PDF package-owned binary asset failures', () => {
  it('reads only the manifest-listed exact bytes and hash', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(bytes));
    const { operation, fail } = start(fetcher);
    expect((await operation.result).value).toEqual(bytes);
    expect(fail).not.toHaveBeenCalled();
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error', credentials: 'same-origin' });
    await operation.dispose();
  });
  it.each(['../font.pfb', '%2e%2e/font.pfb', 'other.pfb'])('rejects an unowned name without a request: %s', async (filename) => {
    const fetcher = vi.fn<typeof fetch>();
    const { operation, fail } = start(fetcher, filename);
    await expect(operation.result).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledTimes(1);
  });
  it.each([new Response('', { status: 404 }), new Response(new Uint8Array([1])), new Response(new Uint8Array([3, 2, 1]))])('reports an upstream body/status/hash failure outside the engine fallback', async (response) => {
    const { operation, fail } = start(vi.fn<typeof fetch>().mockResolvedValue(response));
    await expect(operation.result).rejects.toThrow();
    expect(fail).toHaveBeenCalledTimes(1);
  });
  it('cancels the stream immediately when declared bytes are exceeded', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array([1, 2, 3, 4])); }, cancel });
    const { operation, fail } = start(vi.fn<typeof fetch>().mockResolvedValue(new Response(body)));
    await expect(operation.result).rejects.toThrow(/size/);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(fail).toHaveBeenCalledTimes(1);
  });
});
