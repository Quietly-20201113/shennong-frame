import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

export const DECIMAL_VERSION = '5.8.2-decimal.20261009.1';
export const ROLLBACK_SHA256 =
  '761466a8ef2cb3b75e689630e5c0bd4a9110524da6c3585f49544f8eec895b09';

export function hashDecimalFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function readDecimalArchive(archivePath) {
  const bytes = gunzipSync(readFileSync(archivePath), {
    maxOutputLength: 16 * 1024 * 1024,
  });
  const entries = new Map();
  const text = (offset, length) =>
    bytes
      .subarray(offset, offset + length)
      .toString()
      .replace(/\0.*$/s, '');
  let offset = 0;
  while (offset + 512 <= bytes.length) {
    if (bytes.subarray(offset, offset + 512).every((byte) => byte === 0)) break;
    const name = [text(offset + 345, 155), text(offset, 100)]
      .filter(Boolean)
      .join('/');
    const size = Number.parseInt(text(offset + 124, 12).trim() || '0', 8);
    const type = text(offset + 156, 1);
    assert.ok(
      Number.isSafeInteger(size) &&
        size >= 0 &&
        offset + 512 + size <= bytes.length,
    );
    assert.ok(
      /^package\/(?:dist\/|package\.json$|README\.md$|DECIMAL\.md$|LICENSE$)/.test(
        name,
      ),
    );
    assert.ok(!name.includes('\\') && !name.split('/').includes('..'));
    assert.ok(
      type === '' || type === '0' || type === '5',
      'Reject links and extended archive entries',
    );
    assert.ok(!entries.has(name), 'Duplicate tar path');
    if (type !== '5')
      entries.set(name, bytes.subarray(offset + 512, offset + 512 + size));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  assert.ok(entries.has('package/package.json'));
  return entries;
}

export function readDecimalRollback(archivePath) {
  assert.equal(
    hashDecimalFile(archivePath),
    ROLLBACK_SHA256,
    'Use the immutable registry rollback tar',
  );
  const entries = readDecimalArchive(archivePath);
  const manifest = JSON.parse(entries.get('package/package.json').toString());
  assert.equal(manifest.name, '@shennong/utils');
  assert.equal(manifest.version, '5.8.1-csv.20261008.1');
  assert.deepEqual(Object.keys(manifest.exports), ['.']);
  return { entries, manifest };
}

export function snapshotDecimalSource(packageRoot) {
  const files = {};
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (['node_modules', 'dist'].includes(entry.name)) continue;
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files[path] = hashDecimalFile(path);
    }
  }
  visit(packageRoot);
  const frameworkRoot = resolve(packageRoot, '../..');
  for (const relative of [
    'pnpm-lock.yaml',
    '.changeset/isolated-decimal-calculation.md',
  ]) {
    const path = resolve(frameworkRoot, relative);
    if (statSync(path).isFile()) files[path] = hashDecimalFile(path);
  }
  return files;
}

export function verifyDecimalArtifactIdentity(receiptPath, archivePath) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  assert.equal(receipt.status, 'passed');
  assert.equal(receipt.version, DECIMAL_VERSION);
  assert.equal(resolve(receipt.archivePath), resolve(archivePath));
  assert.equal(
    receipt.sha256,
    hashDecimalFile(archivePath),
    'Tar SHA256 changed',
  );
  assert.equal(
    resolve(receipt.packedRoot),
    resolve(dirname(receiptPath), 'artifact/package'),
    'Unrelated extracted directory',
  );
  const entries = readDecimalArchive(archivePath);
  const manifest = JSON.parse(entries.get('package/package.json').toString());
  assert.equal(manifest.name, '@shennong/utils');
  assert.equal(
    manifest.version,
    DECIMAL_VERSION,
    'Receipt cannot relabel an old tar',
  );
  assert.equal(receipt.rollbackVersion, '5.8.1-csv.20261008.1');
  assert.equal(receipt.rollbackSha256, ROLLBACK_SHA256);
  assert.deepEqual(
    Object.keys(receipt.fileHashes).sort(),
    [...entries.keys()].map((name) => name.slice(8)).sort(),
  );
  for (const [path, hash] of Object.entries(receipt.fileHashes)) {
    assert.equal(
      hashDecimalFile(resolve(receipt.packedRoot, path)),
      hash,
      'Extracted artifact changed',
    );
    assert.equal(
      createHash('sha256')
        .update(entries.get('package/' + path))
        .digest('hex'),
      hash,
    );
  }
  return receipt;
}
