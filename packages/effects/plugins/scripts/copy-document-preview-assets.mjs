import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VERSION = '6.4.299';
const INTEGRITY = 'sha512-AVl138zALtfaAPvADulE0PZThbYzCBS79nL4pOSL/6Sm/4AH5A21BD9VHt97OlCuzJuCpmeZtAtkinisF4Vb1g==';
const PATHS_SHA256 = '5cbb1500eb08714ee697dbe53b92a0fb8aef5bdb9650a198681d174a57e23c72';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function directoryFiles(root, directory) {
  const files = [];
  for (const entry of await readdir(resolve(root, directory), { withFileTypes: true })) {
    assert.ok(!entry.isSymbolicLink(), 'Upstream assets cannot be symlinks');
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await directoryFiles(root, path));
    else { assert.ok(entry.isFile()); files.push(path); }
  }
  return files;
}

export async function copyDocumentPreviewAssets() {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const require = createRequire(resolve(packageRoot, 'package.json'));
  const sourceRoot = await realpath(dirname(require.resolve('pdfjs-dist/package.json')));
  const upstream = JSON.parse(await readFile(resolve(sourceRoot, 'package.json'), 'utf8'));
  assert.equal(upstream.version, VERSION);
  assert.equal(upstream.name, 'pdfjs-dist');
  const destination = resolve(packageRoot, `dist/document-preview/assets/pdfjs/${VERSION}`);
  const paths = ['LICENSE', 'build/pdf.mjs', 'build/pdf.worker.mjs'];
  for (const directory of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) paths.push(...await directoryFiles(sourceRoot, directory));
  paths.sort();
  assert.equal(paths.length, 203);
  assert.equal(hash(JSON.stringify(paths)), PATHS_SHA256, 'Incomplete upstream directory');
  const files = [];
  for (const path of paths) {
    const source = await realpath(resolve(sourceRoot, path));
    assert.ok(!relative(sourceRoot, source).startsWith('..'));
    const bytes = await readFile(source);
    const target = resolve(destination, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    files.push({ path, bytes: bytes.length, sha256: hash(bytes) });
  }
  const manifest = { version: VERSION, upstream: { name: 'pdfjs-dist', version: VERSION, integrity: INTEGRITY }, files };
  const canonical = JSON.stringify(manifest);
  await writeFile(resolve(destination, 'manifest.json'), canonical);
  return { destination, files: files.length, manifestSha256: hash(canonical) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) console.log(JSON.stringify(await copyDocumentPreviewAssets(), null, 2));
