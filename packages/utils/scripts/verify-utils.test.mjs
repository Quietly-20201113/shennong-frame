import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

import { runValidationStages } from './verify-utils.mjs';

const stages = ['typecheck', 'helper tests', 'build'].map((name) => ({
  name,
  cwd: '.',
  args: [name],
}));

test('rejects a real nonzero child exit before starting the next stage', () => {
  const failedStages = [
    { name: 'typecheck', cwd: process.cwd(), args: ['-e', 'process.exit(23)'] },
    { name: 'build', cwd: process.cwd(), args: ['-e', 'process.exit(0)'] },
  ];
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(failedStages, (...args) => {
        calls += 1;
        return spawnSync(...args);
      }),
    /typecheck failed \(23\)/,
  );
  assert.equal(calls, 1);
});

test('runs all stages only when every exit code is zero', () => {
  const visited = [];
  runValidationStages(stages, (executable, args) => {
    assert.equal(executable, process.execPath);
    visited.push(args[0]);
    return { status: 0 };
  });
  assert.deepEqual(visited, ['typecheck', 'helper tests', 'build']);
});

for (const failedIndex of [0, 1, 2]) {
  test(`stops at ${stages[failedIndex].name} when exit code is nonzero`, () => {
    const visited = [];
    assert.throws(
      () =>
        runValidationStages(stages, (executable, args) => {
          visited.push(args[0]);
          return { status: visited.length - 1 === failedIndex ? 2 : 0 };
        }),
      new RegExp(`${stages[failedIndex].name} failed \\(2\\)`),
    );
    assert.deepEqual(
      visited,
      stages.slice(0, failedIndex + 1).map((stage) => stage.name),
    );
  });
}

test('stops when a child cannot start and preserves the cause', () => {
  const cause = new Error('spawn failed');
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(stages, () => {
        calls += 1;
        return { status: null, error: cause };
      }),
    (error) =>
      error.message === 'typecheck could not start' && error.cause === cause,
  );
  assert.equal(calls, 1);
});

test('stops when a child is terminated without an exit code', () => {
  let calls = 0;
  assert.throws(
    () =>
      runValidationStages(stages, () => {
        calls += 1;
        return { status: null, signal: 'SIGTERM' };
      }),
    /typecheck failed \(SIGTERM\)/,
  );
  assert.equal(calls, 1);
});
