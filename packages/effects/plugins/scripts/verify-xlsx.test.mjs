import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';
import {
  createXlsxValidationStages,
  runXlsxValidation,
} from './verify-xlsx.mjs';
import {
  hashXlsxFile,
  XLSX_VERSION,
  readXlsxRollback,
  verifyXlsxArtifactIdentity,
} from './xlsx-artifact-identity.mjs';

const stages = createXlsxValidationStages();
test('orders full type, fail-stop, OOXML, aggregate and isolated builds', () => {
  assert.deepEqual(
    stages.map((stage) => stage.name),
    [
      'plugins full typecheck',
      'XLSX fail-stop tests',
      'XLSX and frozen Word tests',
      'plugins aggregate build',
      'Office isolated build',
      'XLSX actual pack',
      'XLSX artifact and public declarations',
      'XLSX and Word same-tar browser',
    ],
  );
  assert.ok(!stages.some((stage) => stage.args.includes('publish')));
});

test('runs every stage only after the previous stage succeeds', () => {
  const visited = [];
  runValidationStages(stages, (_, args) => {
    visited.push(args);
    return { status: 0 };
  });
  assert.deepEqual(
    visited,
    stages.map((stage) => stage.args),
  );
});

for (const failedIndex of stages.keys()) {
  test(`does not proceed after ${stages[failedIndex].name} fails`, () => {
    let calls = 0;
    assert.throws(
      () =>
        runXlsxValidation(
          stages,
          () => ({
            status: calls++ === failedIndex ? 23 : 0,
          }),
          () => assert.fail('Publication must not run after any gate failure'),
        ),
      /failed \(23\)/,
    );
    assert.equal(calls, failedIndex + 1);
  });
}

test('rejects a real failed process without launching the next stage', () => {
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(
        [
          {
            name: 'real failure',
            cwd: process.cwd(),
            args: ['-e', 'process.exit(23)'],
          },
          {
            name: 'must not run',
            cwd: process.cwd(),
            args: ['-e', 'process.exit(0)'],
          },
        ],
        (...args) => {
          calls++;
          return spawnSync(...args);
        },
      ),
    /real failure failed \(23\)/,
  );
  assert.equal(calls, 1);
});

test('reaches the continuation only after all eight gates', () => {
  let calls = 0;
  let published = false;
  runXlsxValidation(
    stages,
    () => {
      calls++;
      return { status: 0 };
    },
    () => {
      assert.equal(calls, 8);
      published = true;
    },
  );
  assert.equal(published, true);
});

function createIdentityFixture() {
  const root = mkdtempSync(
    resolve(process.cwd(), 'node_modules/.xlsx-identity-'),
  );
  const packedRoot = resolve(root, 'artifact/package');
  mkdirSync(packedRoot, { recursive: true });
  const archivePath = resolve(root, 'candidate.tgz');
  const receiptPath = resolve(root, 'artifact.json');
  writeFileSync(archivePath, 'same-tar-test');
  writeFileSync(resolve(packedRoot, 'package.json'), '{}');
  const receipt = {
    status: 'passed',
    version: XLSX_VERSION,
    archivePath,
    packedRoot,
    sha256: hashXlsxFile(archivePath),
    fileHashes: {
      'package.json': hashXlsxFile(resolve(packedRoot, 'package.json')),
    },
  };
  writeFileSync(receiptPath, JSON.stringify(receipt));
  return { root, packedRoot, archivePath, receiptPath, receipt };
}

test('accepts only the artifact receipt with matching tar and extracted bytes', () => {
  const fixture = createIdentityFixture();
  assert.deepEqual(
    verifyXlsxArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    fixture.receipt,
  );
});

test('rejects tar mutation before browser or publication', () => {
  const fixture = createIdentityFixture();
  writeFileSync(fixture.archivePath, 'different-tar');
  assert.throws(
    () => verifyXlsxArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /SHA256 changed/,
  );
});

test('rejects extracted byte mutation', () => {
  const fixture = createIdentityFixture();
  writeFileSync(
    resolve(fixture.packedRoot, 'package.json'),
    '{"changed":true}',
  );
  assert.throws(
    () => verifyXlsxArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Extracted artifact changed/,
  );
});

test('rejects old extracted directory even with a copied hash map', () => {
  const fixture = createIdentityFixture();
  fixture.receipt.packedRoot = resolve(fixture.root, 'old-artifact/package');
  writeFileSync(fixture.receiptPath, JSON.stringify(fixture.receipt));
  assert.throws(
    () => verifyXlsxArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Unrelated extracted directory/,
  );
});

test('rejects a different tar path even when bytes match', () => {
  const fixture = createIdentityFixture();
  const other = resolve(fixture.root, 'old.tgz');
  writeFileSync(other, readFileSync(fixture.archivePath));
  assert.throws(
    () => verifyXlsxArtifactIdentity(fixture.receiptPath, other),
    /Different tar path/,
  );
});

for (const version of ['5.7.2-office-word.20261009.1', '5.7.1']) {
  test(`installed rollback version ${version} is ${version === '5.7.2-office-word.20261009.1' ? 'accepted' : 'rejected'}`, () => {
    const { root } = createIdentityFixture();
    writeFileSync(
      resolve(root, 'package.json'),
      JSON.stringify({
        name: '@shennong/plugins',
        version,
        exports: {
          '.': { types: './dist/src/index.d.ts', default: './dist/index.mjs' },
          './office': {
            types: './dist/office/index.d.ts',
            default: './dist/office/index.mjs',
          },
        },
      }),
    );
    if (version === '5.7.2-office-word.20261009.1')
      assert.equal(readXlsxRollback(root).version, version);
    else
      assert.throws(
        () => readXlsxRollback(root),
        /Rollback must be installed plugins 5.7.2-office-word.20261009.1/,
      );
  });
}

test('rejects workspace-source rollback exports', () => {
  const { root } = createIdentityFixture();
  writeFileSync(
    resolve(root, 'package.json'),
    JSON.stringify({
      name: '@shennong/plugins',
      version: '5.7.2-office-word.20261009.1',
      exports: { '.': { default: './src/index.ts' } },
    }),
  );
  assert.throws(() => readXlsxRollback(root), /published outputs/);
});

test('preserves spawn failure and stops', () => {
  const cause = new Error('cannot spawn');
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(stages, () => {
        calls++;
        return { status: null, error: cause };
      }),
    (error) => error.cause === cause,
  );
  assert.equal(calls, 1);
});

test('stops when terminated without a status', () => {
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(stages, () => {
        calls++;
        return { status: null, signal: 'SIGTERM' };
      }),
    /failed \(SIGTERM\)/,
  );
  assert.equal(calls, 1);
});
