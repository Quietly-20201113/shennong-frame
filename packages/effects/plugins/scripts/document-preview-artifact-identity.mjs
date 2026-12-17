import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const PREVIEW_VERSION = '5.7.4-document-preview.20261009.1';
export const PREVIEW_BASELINE = '5.7.3-office-xlsx.20261009.2';
export const hashPreviewFile = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

export function verifyPreviewArtifactIdentity(receiptPath, archivePath) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  assert.equal(receipt.status, 'passed');
  assert.equal(receipt.version, PREVIEW_VERSION);
  assert.equal(receipt.archivePath, resolve(archivePath), 'Different preview tar path');
  assert.equal(receipt.sha256, hashPreviewFile(archivePath), 'Preview tar SHA256 changed');
  const expectedRoot = resolve(dirname(receiptPath), 'artifact/package');
  assert.equal(receipt.packedRoot, expectedRoot, 'Unrelated extracted preview directory');
  assert.ok(receipt.fileHashes && Object.keys(receipt.fileHashes).length > 0);
  for (const [path, hash] of Object.entries(receipt.fileHashes)) {
    assert.ok(!path.includes('..') && !path.includes('\\') && !path.startsWith('/'));
    assert.equal(hashPreviewFile(resolve(expectedRoot, path)), hash, `Extracted preview changed: ${path}`);
  }
  return receipt;
}
