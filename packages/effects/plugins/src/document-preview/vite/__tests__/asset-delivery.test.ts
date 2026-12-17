// @vitest-environment node
import { createServer } from 'node:http';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { assetNamespace, createAssetMiddleware, createAssetModule } from '../asset-delivery';

const hash = 'a'.repeat(64);
describe('Vite fixed asset namespace', () => {
  it.each(['/', '/design/'])('serves exact GET/HEAD bytes at %s and rejects unknown/malicious paths', async (base) => {
    const bytes = new Uint8Array([1, 2, 3]);
    const middleware = createAssetMiddleware(base, hash, new Map([['build/pdf.worker.mjs', bytes]]));
    const server = createServer((request, response) => middleware(request, response, () => { response.statusCode = 418; response.end(); }));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing test server');
      const origin = `http://127.0.0.1:${address.port}`;
      const prefix = `${base}${assetNamespace(hash)}`;
      const response = await fetch(`${origin}${prefix}build/pdf.worker.mjs`);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/javascript');
      expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([...bytes]);
      const head = await fetch(`${origin}${prefix}build/pdf.worker.mjs`, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(head.headers.get('content-length')).toBe('3');
      expect((await head.arrayBuffer()).byteLength).toBe(0);
      for (const path of ['absent', '%2fsecret', 'build/%252e%252e/secret']) expect((await fetch(`${origin}${prefix}${path}`)).status).toBe(404);
      expect((await fetch(`${origin}${prefix}build/pdf.worker.mjs`, { method: 'POST' })).status).toBe(405);
      expect(createAssetModule(base, hash)).toContain(`${prefix}build/pdf.worker.mjs`);
      expect(createAssetModule(base, hash)).toContain(`${prefix}cmaps/`);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
  it.each(['https://cdn.invalid/', '//cdn.invalid/', 'relative/', '/a/../', '/%2e/', '/a\\b/'])('rejects unsupported base %s', (base) => {
    expect(() => createAssetModule(base, hash)).toThrow();
  });
});
