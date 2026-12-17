import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const OFFICE_VERSION = '5.7.2-office-word.20261009.1';

export function hashOfficeFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function readOfficeRollback(legacyRoot) {
  const manifest = JSON.parse(
    readFileSync(resolve(legacyRoot, 'package.json'), 'utf8'),
  );
  assert.equal(manifest.name, '@shennong/plugins');
  assert.equal(
    manifest.version,
    '5.7.1',
    'Rollback must be installed plugins 5.7.1',
  );
  assert.ok(
    manifest.exports['.'].default.startsWith('./dist/'),
    'Rollback exports must be published outputs',
  );
  assert.ok(!manifest.exports['./office']);
  return manifest;
}

export function verifyOfficeArtifactIdentity(receiptPath, archivePath) {
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  assert.equal(receipt.status, 'passed');
  assert.equal(receipt.version, OFFICE_VERSION);
  assert.equal(
    resolve(receipt.archivePath),
    resolve(archivePath),
    'Different tar path',
  );
  assert.equal(
    receipt.sha256,
    hashOfficeFile(archivePath),
    'Tar SHA256 changed',
  );
  assert.equal(
    resolve(receipt.packedRoot),
    resolve(dirname(receiptPath), 'artifact/package'),
    'Unrelated extracted directory',
  );
  assert.ok(Object.keys(receipt.fileHashes).includes('package.json'));
  for (const [path, hash] of Object.entries(receipt.fileHashes)) {
    assert.ok(
      !path.includes('..') && !path.includes('\\') && !path.startsWith('/'),
    );
    assert.equal(
      hashOfficeFile(resolve(receipt.packedRoot, path)),
      hash,
      `Extracted artifact changed: ${path}`,
    );
  }
  return receipt;
}
