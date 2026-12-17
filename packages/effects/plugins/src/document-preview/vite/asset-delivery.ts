import type { IncomingMessage, ServerResponse } from 'node:http';
import { PDF_VERSION } from './asset-manifest';

export const ASSET_MODULE_ID = 'virtual:shennong-document-preview-assets';
export const RESOLVED_ASSET_MODULE_ID = `\0${ASSET_MODULE_ID}`;

export function assetNamespace(hash: string) {
  return `document-preview/pdfjs-${PDF_VERSION}-${hash}/`;
}

export function createAssetModule(base: string, hash: string, files: readonly { path: string; bytes: number; sha256: string }[] = []) {
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base)) throw new Error('Document assets need a local absolute Vite base');
  const root = `${base}${assetNamespace(hash)}`;
  return `export const assets = ${JSON.stringify({ version: PDF_VERSION, manifestSha256: hash, workerUrl: `${root}build/pdf.worker.mjs`, cMapUrl: `${root}cmaps/`, standardFontDataUrl: `${root}standard_fonts/`, wasmUrl: `${root}wasm/`, iccUrl: `${root}iccs/`, files })};`;
}

function contentType(path: string) {
  if (/\.m?js$/.test(path)) return 'text/javascript';
  if (path.endsWith('.wasm')) return 'application/wasm';
  if (path.endsWith('.json')) return 'application/json';
  if (path.endsWith('.ttf')) return 'font/ttf';
  return 'application/octet-stream';
}

export function createAssetMiddleware(base: string, hash: string, assets: ReadonlyMap<string, Uint8Array>) {
  const prefix = `${base}${assetNamespace(hash)}`;
  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const raw = request.url ?? '';
    // Match the controlled namespace before decoding, never build a filesystem path from a URL.
    const pathname = raw.split('?')[0] ?? '';
    if (!pathname.startsWith(`${base}document-preview/`)) return next();
    if (!pathname.startsWith(prefix) || pathname.includes('%') || pathname.includes('\\') || pathname.includes('#') || (request.method !== 'GET' && request.method !== 'HEAD')) {
      response.statusCode = request.method !== 'GET' && request.method !== 'HEAD' ? 405 : 404;
      response.end();
      return;
    }
    const path = pathname.slice(prefix.length);
    const bytes = assets.get(path);
    if (!bytes) { response.statusCode = 404; response.end(); return; }
    response.setHeader('Content-Type', contentType(path));
    response.setHeader('Content-Length', bytes.length);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.statusCode = 200;
    response.end(request.method === 'HEAD' ? undefined : bytes);
  };
}
