import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';

import {
  DECIMAL_VERSION,
  ROLLBACK_SHA256,
  hashDecimalFile,
  verifyDecimalArtifactIdentity,
} from './decimal-artifact-identity.mjs';

function createIdentityFixture() {
  const directory = mkdtempSync(resolve(tmpdir(), 'decimal-identity-fixture-'));
  const packedRoot = resolve(directory, 'artifact/package');
  mkdirSync(packedRoot, { recursive: true });
  const contents = {
    'package.json': JSON.stringify({
      name: '@shennong/utils',
      version: DECIMAL_VERSION,
    }),
    'dist/index.mjs': 'export const fixture = true;',
  };
  const chunks = [];
  for (const [name, text] of Object.entries(contents)) {
    const bytes = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write('package/' + name);
    header.write(bytes.length.toString(8).padStart(11, '0') + '\0', 124);
    header.write('0', 156);
    chunks.push(
      header,
      bytes,
      Buffer.alloc((512 - (bytes.length % 512)) % 512),
    );
    const path = resolve(packedRoot, name);
    mkdirSync(resolve(path, '..'), { recursive: true });
    writeFileSync(path, bytes);
  }
  const archivePath = resolve(directory, 'fixture.tgz');
  writeFileSync(
    archivePath,
    gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)])),
  );
  const receiptPath = resolve(directory, 'artifact.json');
  const receipt = {
    status: 'passed',
    version: DECIMAL_VERSION,
    archivePath,
    packedRoot,
    sha256: hashDecimalFile(archivePath),
    rollbackVersion: '5.8.1-csv.20261008.1',
    rollbackSha256: ROLLBACK_SHA256,
    fileHashes: Object.fromEntries(
      Object.entries(contents).map(([name, text]) => [
        name,
        createHash('sha256').update(text).digest('hex'),
      ]),
    ),
  };
  writeFileSync(receiptPath, JSON.stringify(receipt));
  return { directory, archivePath, receiptPath, receipt };
}

test('checks matching synthetic identity only; this fixture is not a passed publication gate', () => {
  const fixture = createIdentityFixture();
  assert.equal(
    verifyDecimalArtifactIdentity(fixture.receiptPath, fixture.archivePath)
      .version,
    DECIMAL_VERSION,
  );
});

for (const mutation of [
  'status',
  'version',
  'path',
  'sha256',
  'directory',
  'missing-file',
  'rollback',
]) {
  test('rejects receipt mutation ' + mutation, () => {
    const fixture = createIdentityFixture();
    const receipt = fixture.receipt;
    switch (mutation) {
      case 'status':
        receipt.status = 'failed';
        break;
      case 'version':
        receipt.version = '5.8.1';
        break;
      case 'path':
        receipt.archivePath = resolve(fixture.directory, 'unrelated.tgz');
        break;
      case 'sha256':
        receipt.sha256 = '0'.repeat(64);
        break;
      case 'directory':
        receipt.packedRoot = resolve(fixture.directory, 'unrelated');
        break;
      case 'missing-file':
        delete receipt.fileHashes['dist/index.mjs'];
        break;
      case 'rollback':
        receipt.rollbackSha256 = '0'.repeat(64);
        break;
    }
    writeFileSync(fixture.receiptPath, JSON.stringify(receipt));
    assert.throws(() =>
      verifyDecimalArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    );
  });
}

test('rejects a modified extracted file', () => {
  const fixture = createIdentityFixture();
  writeFileSync(
    resolve(fixture.receipt.packedRoot, 'dist/index.mjs'),
    'changed',
  );
  assert.throws(
    () =>
      verifyDecimalArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Extracted artifact changed/,
  );
});

test('rejects changed tar even when the extracted files are unchanged', () => {
  const fixture = createIdentityFixture();
  const bytes = readFileSync(fixture.archivePath);
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(fixture.archivePath, bytes);
  assert.throws(
    () =>
      verifyDecimalArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Tar SHA256 changed/,
  );
});
