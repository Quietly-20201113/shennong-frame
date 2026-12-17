// @vitest-environment node
import { mkdtemp, mkdir, readFile, writeFile, cp, readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { hashAsset, loadPdfAssetManifest, PDF_UPSTREAM_INTEGRITY, PDF_VERSION } from '../asset-manifest';

let pristine: string;
async function filesUnder(root: string, directory: string): Promise<string[]> {
  const paths: string[] = [];
  for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) paths.push(...await filesUnder(root, path));
    else paths.push(path);
  }
  return paths;
}
beforeAll(async () => {
  pristine = await mkdtemp(resolve(process.cwd(), 'node_modules/.preview-assets-pristine-'));
  const require = createRequire(resolve(process.cwd(), 'packages/effects/plugins/package.json'));
  const source = dirname(require.resolve('pdfjs-dist/package.json'));
  const paths = ['LICENSE', 'build/pdf.mjs', 'build/pdf.worker.mjs'];
  for (const directory of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) paths.push(...await filesUnder(source, directory));
  paths.sort();
  const files = [];
  for (const path of paths) {
    const bytes = await readFile(resolve(source, path));
    await mkdir(dirname(resolve(pristine, path)), { recursive: true });
    await writeFile(resolve(pristine, path), bytes);
    files.push({ path, bytes: bytes.length, sha256: hashAsset(bytes) });
  }
  await writeFile(resolve(pristine, 'manifest.json'), JSON.stringify({ version: PDF_VERSION, upstream: { name: 'pdfjs-dist', version: PDF_VERSION, integrity: PDF_UPSTREAM_INTEGRITY }, files }));
});
async function scratch() {
  const root = await mkdtemp(resolve(process.cwd(), 'node_modules/.preview-assets-negative-'));
  await cp(pristine, root, { recursive: true });
  return root;
}
describe('complete same-version PDF asset manifest', () => {
  it('accepts all 203 real assets and canonical manifest identity', async () => {
    const verified = await loadPdfAssetManifest(pristine);
    expect(verified.manifest.files).toHaveLength(203);
    expect(verified.assets.size).toBe(204);
    expect(hashAsset(verified.assets.get('manifest.json')!)).toBe(verified.manifestSha256);
  });
  it('rejects a missing required worker before consumer compilation', async () => {
    const root = await scratch();
    await rm(resolve(root, 'build/pdf.worker.mjs'));
    await expect(loadPdfAssetManifest(root)).rejects.toThrow(/missing/);
  });
  it('rejects mutated decoder bytes rather than changing release identity', async () => {
    const root = await scratch();
    await writeFile(resolve(root, 'wasm/openjpeg.wasm'), 'altered');
    await expect(loadPdfAssetManifest(root)).rejects.toThrow(/identity/);
  });
  it('rejects unlisted files even if no current PDF requests them', async () => {
    const root = await scratch();
    await writeFile(resolve(root, 'wasm/unowned.js'), 'unowned');
    await expect(loadPdfAssetManifest(root)).rejects.toThrow(/Unexpected/);
  });
  it('rejects a hand-selected subset manifest', async () => {
    const root = await scratch();
    const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
    manifest.files.pop();
    await writeFile(resolve(root, 'manifest.json'), JSON.stringify(manifest));
    await expect(loadPdfAssetManifest(root)).rejects.toThrow(/incomplete/);
  });
  it('rejects wrong engine release and escaping manifest paths', async () => {
    for (const mutation of ['version', 'path']) {
      const root = await scratch();
      const manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
      if (mutation === 'version') manifest.upstream.version = '6.4.300';
      else manifest.files[0].path = '../outside';
      await writeFile(resolve(root, 'manifest.json'), JSON.stringify(manifest));
      await expect(loadPdfAssetManifest(root)).rejects.toThrow();
    }
  });
});
