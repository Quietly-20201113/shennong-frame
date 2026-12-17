import { createHash } from 'node:crypto';
import { readFile, realpath, readdir, lstat } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';

export const PDF_VERSION = '6.4.299';
export const PDF_UPSTREAM_INTEGRITY = 'sha512-AVl138zALtfaAPvADulE0PZThbYzCBS79nL4pOSL/6Sm/4AH5A21BD9VHt97OlCuzJuCpmeZtAtkinisF4Vb1g==';
const ASSET_PATHS_SHA256 = '5cbb1500eb08714ee697dbe53b92a0fb8aef5bdb9650a198681d174a57e23c72';
const ASSET_COUNT = 203;

export interface PdfAssetManifest {
  version: string;
  upstream: { name: string; version: string; integrity: string };
  files: { path: string; bytes: number; sha256: string }[];
}

export function hashAsset(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

function readManifest(value: unknown): PdfAssetManifest {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== PDF_VERSION || !('upstream' in value) || !value.upstream || typeof value.upstream !== 'object' || !('files' in value) || !Array.isArray(value.files)) throw new Error('Invalid PDF asset manifest');
  const upstream = value.upstream;
  if (!('name' in upstream) || upstream.name !== 'pdfjs-dist' || !('version' in upstream) || upstream.version !== PDF_VERSION || !('integrity' in upstream) || upstream.integrity !== PDF_UPSTREAM_INTEGRITY) throw new Error('PDF asset release identity disagrees');
  const files: PdfAssetManifest['files'] = value.files.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('path' in entry) || typeof entry.path !== 'string' || !('bytes' in entry) || typeof entry.bytes !== 'number' || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || !('sha256' in entry) || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Invalid PDF asset entry');
    const path = entry.path;
    if (isAbsolute(path) || path.includes('\\') || path.includes('%') || path.split('/').some((segment) => !segment || segment === '.' || segment === '..')) throw new Error('Invalid PDF asset path');
    return { path, bytes: entry.bytes, sha256: entry.sha256 };
  });
  const paths = files.map((file) => file.path);
  if (files.length !== ASSET_COUNT || new Set(paths).size !== files.length || hashAsset(JSON.stringify(paths)) !== ASSET_PATHS_SHA256) throw new Error('PDF asset directory is incomplete or not canonical');
  return { version: PDF_VERSION, upstream: { name: 'pdfjs-dist', version: PDF_VERSION, integrity: PDF_UPSTREAM_INTEGRITY }, files };
}

async function collectActualPaths(root: string, path = ''): Promise<string[]> {
  const paths: string[] = [];
  for (const entry of await readdir(resolve(root, path), { withFileTypes: true })) {
    const next = path ? `${path}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error('PDF asset symlinks are not allowed');
    if (entry.isDirectory()) paths.push(...await collectActualPaths(root, next));
    else if (entry.isFile()) paths.push(next);
    else throw new Error('Invalid PDF asset file kind');
  }
  return paths;
}

export async function loadPdfAssetManifest(assetRoot: string) {
  const root = await realpath(assetRoot);
  const manifestBytes = await readFile(resolve(root, 'manifest.json'));
  const manifest = readManifest(JSON.parse(manifestBytes.toString('utf8')));
  const canonical = JSON.stringify(manifest);
  const manifestSha256 = hashAsset(canonical);
  const expectedPaths = [...manifest.files.map((entry) => entry.path), 'manifest.json'].sort();
  if (JSON.stringify((await collectActualPaths(root)).sort()) !== JSON.stringify(expectedPaths)) throw new Error('Unexpected or missing PDF asset file');
  const assets = new Map<string, Uint8Array>();
  for (const entry of manifest.files) {
    const requested = resolve(root, entry.path);
    if ((await lstat(requested)).isSymbolicLink()) throw new Error('PDF asset symlink');
    const file = await realpath(requested);
    const local = relative(root, file);
    if (isAbsolute(local) || local.startsWith('..')) throw new Error('PDF asset escapes package');
    const bytes = await readFile(file);
    if (bytes.length !== entry.bytes || hashAsset(bytes) !== entry.sha256) throw new Error(`PDF asset identity disagrees: ${entry.path}`);
    assets.set(entry.path, bytes);
  }
  assets.set('manifest.json', new TextEncoder().encode(canonical));
  return { manifest, manifestSha256, assets };
}
