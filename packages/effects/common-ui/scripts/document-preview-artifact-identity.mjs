import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

export const COMMON_UI_PREVIEW_VERSION = '5.8.5-document-preview.20261010.2';
export const COMMON_UI_BASELINE_VERSION = '5.8.4-query-wrap.20261008.1';
export const hashFile = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

export function listTarFiles(archive) {
  const lines = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const files = lines.filter((path) => !path.endsWith('/'));
  assert(new Set(files).size === files.length, 'Duplicate archive paths');
  for (const path of lines) {
    assert(/^package(?:\/|$)/.test(path) && !path.includes('\\') && !path.split('/').some((segment) => segment === '..' || segment === '.'), `Unsafe tar path ${path}`);
    assert(!/(?:__tests__|\.npmrc|\.env|\.map$)/.test(path), `Unexpected private artifact ${path}`);
  }
  const verbose = execFileSync('tar', ['-tvf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert(verbose.every((line) => /^[-d]/.test(line)), 'Links and special files are not allowed in preview tar');
  return files.map((path) => path.slice('package/'.length)).sort();
}
function diskFiles(root, directory = '') {
  return readdirSync(resolve(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = [directory, entry.name].filter(Boolean).join('/');
    if (path === 'node_modules') return [];
    assert(!entry.isSymbolicLink(), `Artifact symlink ${path}`);
    return entry.isDirectory() ? diskFiles(root, path) : [path];
  }).sort();
}
export function verifyArtifactIdentity(receiptPath, archivePath, expectedName, expectedVersion) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  const archive = resolve(archivePath);
  assert.equal(receipt.status, 'passed');
  assert.equal(receipt.archivePath, archive);
  assert.equal(receipt.version, expectedVersion);
  assert.equal(receipt.sha256, hashFile(archive), 'Actual tar hash changed');
  const root = resolve(dirname(receiptPath), 'artifact/package');
  assert.equal(receipt.packedRoot, root, 'Receipt must identify its own extracted artifact');
  assert(!lstatSync(root).isSymbolicLink(), 'Packed root cannot be a source link');
  const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  assert.equal(manifest.name, expectedName);
  assert.equal(manifest.version, expectedVersion);
  const files = listTarFiles(archive);
  assert.deepEqual(Object.keys(receipt.fileHashes).sort(), files, 'Receipt must hash every tar file');
  assert.deepEqual(diskFiles(root), files, 'Extracted file list changed');
  for (const path of files) {
    const absolute = realpathSync(resolve(root, path));
    assert(!relative(realpathSync(root), absolute).startsWith('..'));
    assert.equal(hashFile(absolute), receipt.fileHashes[path], `Extracted artifact changed: ${path}`);
  }
  return receipt;
}

