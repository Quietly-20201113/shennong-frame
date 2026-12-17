import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { runValidationStages } from '../../../utils/scripts/verify-utils.mjs';
import {
  createOfficeValidationStages,
  runOfficeValidation,
} from './verify-office.mjs';
import {
  hashOfficeFile,
  OFFICE_VERSION,
  readOfficeRollback,
  verifyOfficeArtifactIdentity,
} from './office-artifact-identity.mjs';

const stages = createOfficeValidationStages();
test('orders full type, fail-stop, OOXML, aggregate and isolated builds', () => {
  assert.deepEqual(
    stages.map((stage) => stage.name),
    [
      'plugins full typecheck',
      'Office fail-stop tests',
      'Office OOXML tests',
      'plugins aggregate build',
      'Office isolated build',
      'Office actual pack',
      'Office artifact and public declarations',
      'Office same-tar browser',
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
        runOfficeValidation(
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
  runOfficeValidation(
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
    resolve(process.cwd(), 'node_modules/.office-identity-'),
  );
  const packedRoot = resolve(root, 'artifact/package');
  mkdirSync(packedRoot, { recursive: true });
  const archivePath = resolve(root, 'candidate.tgz');
  const receiptPath = resolve(root, 'artifact.json');
  writeFileSync(archivePath, 'same-tar-test');
  writeFileSync(resolve(packedRoot, 'package.json'), '{}');
  const receipt = {
    status: 'passed',
    version: OFFICE_VERSION,
    archivePath,
    packedRoot,
    sha256: hashOfficeFile(archivePath),
    fileHashes: {
      'package.json': hashOfficeFile(resolve(packedRoot, 'package.json')),
    },
  };
  writeFileSync(receiptPath, JSON.stringify(receipt));
  return { root, packedRoot, archivePath, receiptPath, receipt };
}

test('accepts only the artifact receipt with matching tar and extracted bytes', () => {
  const fixture = createIdentityFixture();
  assert.deepEqual(
    verifyOfficeArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    fixture.receipt,
  );
});

test('rejects tar mutation before browser or publication', () => {
  const fixture = createIdentityFixture();
  writeFileSync(fixture.archivePath, 'different-tar');
  assert.throws(
    () =>
      verifyOfficeArtifactIdentity(fixture.receiptPath, fixture.archivePath),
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
    () =>
      verifyOfficeArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Extracted artifact changed/,
  );
});

test('rejects old extracted directory even with a copied hash map', () => {
  const fixture = createIdentityFixture();
  fixture.receipt.packedRoot = resolve(fixture.root, 'old-artifact/package');
  writeFileSync(fixture.receiptPath, JSON.stringify(fixture.receipt));
  assert.throws(
    () =>
      verifyOfficeArtifactIdentity(fixture.receiptPath, fixture.archivePath),
    /Unrelated extracted directory/,
  );
});

test('rejects a different tar path even when bytes match', () => {
  const fixture = createIdentityFixture();
  const other = resolve(fixture.root, 'old.tgz');
  writeFileSync(other, readFileSync(fixture.archivePath));
  assert.throws(
    () => verifyOfficeArtifactIdentity(fixture.receiptPath, other),
    /Different tar path/,
  );
});

for (const version of ['5.7.1', '5.7.2']) {
  test(`installed rollback version ${version} is ${version === '5.7.1' ? 'accepted' : 'rejected'}`, () => {
    const { root } = createIdentityFixture();
    writeFileSync(
      resolve(root, 'package.json'),
      JSON.stringify({
        name: '@shennong/plugins',
        version,
        exports: {
          '.': { types: './dist/src/index.d.ts', default: './dist/index.mjs' },
        },
      }),
    );
    if (version === '5.7.1')
      assert.equal(readOfficeRollback(root).version, version);
    else
      assert.throws(
        () => readOfficeRollback(root),
        /Rollback must be installed plugins 5.7.1/,
      );
  });
}

test('rejects workspace-source rollback exports', () => {
  const { root } = createIdentityFixture();
  writeFileSync(
    resolve(root, 'package.json'),
    JSON.stringify({
      name: '@shennong/plugins',
      version: '5.7.1',
      exports: { '.': { default: './src/index.ts' } },
    }),
  );
  assert.throws(() => readOfficeRollback(root), /published outputs/);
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
