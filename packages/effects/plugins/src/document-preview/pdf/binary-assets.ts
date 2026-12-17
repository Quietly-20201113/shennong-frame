import type { PreviewContext } from '../operation';

interface PdfBinaryAssets {
  readonly cMapUrl: string;
  readonly standardFontDataUrl: string;
  readonly wasmUrl: string;
  readonly files: readonly { readonly path: string; readonly bytes: number; readonly sha256: string }[];
}

export function createPdfBinaryDataFactory(assets: PdfBinaryAssets, context: PreviewContext, fail: (error: unknown) => void) {
  const files = new Map(assets.files.map((file) => [file.path, file]));
  const directories = { cMapUrl: 'cmaps/', standardFontDataUrl: 'standard_fonts/', wasmUrl: 'wasm/' };
  return class PdfBinaryDataFactory {
    async fetch(request: { kind: string; filename: string }) {
      let response: Response | undefined;
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        context.assertActive();
        const { kind, filename } = request;
        if (kind !== 'cMapUrl' && kind !== 'standardFontDataUrl' && kind !== 'wasmUrl') throw new Error('Unknown PDF asset kind');
        if (!/^[A-Za-z0-9_.-]+$/.test(filename) || filename === '.' || filename === '..') throw new Error('Invalid PDF asset name');
        const expected = files.get(`${directories[kind]}${filename}`);
        if (!expected) throw new Error('PDF asset is not in the package manifest');
        const url = new URL(`${assets[kind]}${filename}`, globalThis.location.href);
        if (url.origin !== globalThis.location.origin || !/^https?:$/.test(url.protocol)) throw new Error('PDF asset must be project-owned');
        response = await fetch(url, { signal: context.signal, credentials: 'same-origin', redirect: 'error' });
        if (!response.ok || !response.body) throw new Error('PDF asset could not be read');
        reader = response.body.getReader();
        const bytes = new Uint8Array(expected.bytes);
        let offset = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          offset += chunk.value.byteLength;
          if (offset > expected.bytes) throw new Error('PDF asset size disagrees');
          bytes.set(chunk.value, offset - chunk.value.byteLength);
        }
        if (offset !== expected.bytes) throw new Error('PDF asset size disagrees');
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const hash = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
        if (hash !== expected.sha256) throw new Error('PDF asset content disagrees');
        context.assertActive();
        return bytes;
      } catch (error) {
        // PDF.js can turn font/decoder failures into warnings; the operation must still fail.
        fail(error);
        throw error;
      } finally {
        if (reader) {
          await reader.cancel();
          reader.releaseLock();
        } else if (response?.body) await response.body.cancel();
      }
    }
  };
}
