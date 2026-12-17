import { describe, expect, it, vi } from 'vitest';

import {
  normalizeShennongSigningRoles,
  useShennongSigningLaunchWorkflow,
} from '../use-signing-launch-workflow';

function deferred<T>() {
  let reject!: (reason?: unknown) => void;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    reject = rejectPromise;
    resolve = resolvePromise;
  });
  return { promise, reject, resolve };
}

describe('normalizeShennongSigningRoles', () => {
  it('sorts roles by the explicit business order', () => {
    const roles = normalizeShennongSigningRoles([
      { fieldPlacement: { key: 'review' }, key: 'reviewer', order: 2 },
      { fieldPlacement: { key: 'apply' }, key: 'applicant', order: 1 },
    ]);

    expect(roles.map((role) => role.key)).toEqual(['applicant', 'reviewer']);
  });

  it.each([
    [
      'role',
      [
        { fieldPlacement: { key: 'a' }, key: 'same', order: 1 },
        { fieldPlacement: { key: 'b' }, key: 'same', order: 2 },
      ],
    ],
    [
      'field',
      [
        { fieldPlacement: { key: 'same' }, key: 'a', order: 1 },
        { fieldPlacement: { key: 'same' }, key: 'b', order: 2 },
      ],
    ],
    [
      'order',
      [
        { fieldPlacement: { key: 'a' }, key: 'a', order: 1 },
        { fieldPlacement: { key: 'b' }, key: 'b', order: 1 },
      ],
    ],
  ])('rejects duplicate %s configuration', (_kind, roles) => {
    expect(() => normalizeShennongSigningRoles(roles)).toThrow('Duplicate');
  });
});

describe('useShennongSigningLaunchWorkflow', () => {
  it('validates, prepares documents and submits in order', async () => {
    const calls: string[] = [];
    const workflow = useShennongSigningLaunchWorkflow({
      validate: () => {
        calls.push('validate');
      },
      prepareDocuments: async () => {
        calls.push('prepare');
        return ['document'];
      },
      submit: async ({ documents }) => {
        calls.push(`submit:${documents[0]}`);
        return 'task-id';
      },
    });

    await expect(workflow.run({ signer: 'user-id' })).resolves.toBe('task-id');
    expect(calls).toEqual(['validate', 'prepare', 'submit:document']);
    expect(workflow.stage.value).toBe('success');
    expect(workflow.isRunning.value).toBe(false);
  });

  it('deduplicates repeated launch actions while a task is running', async () => {
    const pending = deferred<string>();
    const submit = vi.fn(() => pending.promise);
    const workflow = useShennongSigningLaunchWorkflow({
      prepareDocuments: async () => ['document'],
      submit,
    });

    const firstRun = workflow.run({ signer: 'user-id' });
    const secondRun = workflow.run({ signer: 'user-id' });
    expect(firstRun).toBe(secondRun);
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce());
    pending.resolve('task-id');
    await firstRun;
  });

  it('keeps a failed workflow retryable', async () => {
    const submit = vi
      .fn()
      .mockRejectedValueOnce(new Error('签署服务暂不可用'))
      .mockResolvedValueOnce('task-id');
    const workflow = useShennongSigningLaunchWorkflow({
      prepareDocuments: async () => ['document'],
      submit,
    });

    await expect(workflow.run({ signer: 'user-id' })).rejects.toThrow(
      '签署服务暂不可用',
    );
    expect(workflow.stage.value).toBe('error');
    await expect(workflow.run({ signer: 'user-id' })).resolves.toBe('task-id');
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('ignores a late result after reset and allows a new launch', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const submit = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const workflow = useShennongSigningLaunchWorkflow({
      prepareDocuments: async () => ['document'],
      submit,
    });

    const firstRun = workflow.run({ signer: 'first' });
    await Promise.resolve();
    await Promise.resolve();
    workflow.reset();
    const secondRun = workflow.run({ signer: 'second' });
    await Promise.resolve();
    await Promise.resolve();
    first.resolve('old-task');
    await firstRun;

    expect(workflow.stage.value).toBe('submitting');
    expect(workflow.isRunning.value).toBe(true);
    second.resolve('new-task');
    await expect(secondRun).resolves.toBe('new-task');
    expect(workflow.stage.value).toBe('success');
  });
});
