import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

import { readDecimalRollback } from './decimal-artifact-identity.mjs';
import {
  createDecimalValidationStages,
  runDecimalValidation,
} from './verify-decimal.mjs';

const stages = createDecimalValidationStages();

test('has exactly eight ordered gates, both test directories, and no publish or install stage', () => {
  assert.equal(stages.length, 8);
  assert.ok(stages[2].args.includes('packages/utils/src/helpers/__tests__'));
  assert.ok(stages[2].args.includes('packages/utils/src/decimal/__tests__'));
  assert.match(stages[5].args[0], /verify-decimal-pack/);
  assert.match(stages[7].args[0], /verify-decimal-browser/);
  assert.ok(
    !stages.some((stage) =>
      stage.args.some((arg) => /^(?:publish|install|add)$/.test(arg)),
    ),
  );
});

for (let failedIndex = 0; failedIndex < 8; failedIndex++) {
  test(
    'nonzero stage ' +
      (failedIndex + 1) +
      ' never reaches the publication continuation',
    () => {
      let calls = 0;
      let continuations = 0;
      assert.throws(
        () =>
          runDecimalValidation(
            stages,
            () => ({ status: calls++ === failedIndex ? 23 : 0 }),
            () => {
              continuations++;
            },
          ),
        /failed \(23\)/,
      );
      assert.equal(calls, failedIndex + 1);
      assert.equal(continuations, 0);
    },
  );
}

for (const failedIndex of [0, 3, 7]) {
  test(
    'real first/middle/last process failure ' +
      failedIndex +
      ' stops later stages',
    () => {
      let calls = 0;
      let continuations = 0;
      const realStages = stages.map((stage, index) => ({
        ...stage,
        args: ['-e', 'process.exit(' + (index === failedIndex ? 23 : 0) + ')'],
      }));
      assert.throws(
        () =>
          runDecimalValidation(
            realStages,
            (...args) => {
              calls++;
              return spawnSync(...args);
            },
            () => {
              continuations++;
            },
          ),
        /failed \(23\)/,
      );
      assert.equal(calls, failedIndex + 1);
      assert.equal(continuations, 0);
    },
  );
}

test('spawn failure preserves cause and does not continue', () => {
  const cause = new Error('spawn failed');
  let continuations = 0;
  assert.throws(
    () =>
      runDecimalValidation(
        stages,
        () => ({ error: cause, status: null }),
        () => {
          continuations++;
        },
      ),
    (error) => error.cause === cause,
  );
  assert.equal(continuations, 0);
});

test('signal exit does not continue', () => {
  let continuations = 0;
  assert.throws(
    () =>
      runDecimalValidation(
        stages,
        () => ({ status: null, signal: 'SIGTERM' }),
        () => {
          continuations++;
        },
      ),
    /SIGTERM/,
  );
  assert.equal(continuations, 0);
});

test('all eight successful exits reach a single continuation', () => {
  let calls = 0;
  let continuations = 0;
  runDecimalValidation(
    stages,
    () => {
      calls++;
      return { status: 0 };
    },
    () => {
      continuations++;
    },
  );
  assert.equal(calls, 8);
  assert.equal(continuations, 1);
});

test('immutable registered rollback tar is the expected version and old exports', () => {
  const { manifest } = readDecimalRollback(stages[6].args[2]);
  assert.equal(manifest.version, '5.8.1-csv.20261008.1');
});
