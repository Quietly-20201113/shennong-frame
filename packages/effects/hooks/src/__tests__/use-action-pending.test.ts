import { effectScope } from 'vue';
import { describe, expect, it, vi } from 'vitest';

import { useActionPending } from '../use-action-pending';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

describe('useActionPending', () => {
  it('locks synchronously and shares the entire pending operation', async () => {
    const state = useActionPending();
    const pending = deferred();
    const operation = vi.fn(() => pending.promise);
    const first = state.run('restore:A', operation);
    expect(state.isPending('restore:A')).toBe(true);
    expect(state.isRunning.value).toBe(true);
    expect(state.run('restore:A', operation)).toBe(first);
    await Promise.resolve();
    expect(operation).toHaveBeenCalledOnce();
    pending.resolve();
    await first;
    expect(state.isPending('restore:A')).toBe(false);
  });

  it('retains independent records across A-B-A and completion', async () => {
    const state = useActionPending();
    const recordA = deferred();
    const recordB = deferred();
    const operationA = vi.fn(() => recordA.promise);
    const first = state.run('A', operationA);
    const second = state.run('B', () => recordB.promise);
    expect(state.run('A', operationA)).toBe(first);
    await Promise.resolve();
    recordA.resolve();
    await first;
    expect(state.isPending('A')).toBe(false);
    expect(state.isPending('B')).toBe(true);
    recordB.resolve();
    await second;
    expect(operationA).toHaveBeenCalledOnce();
    expect(state.isRunning.value).toBe(false);
  });

  it.each(['sync', 'async'])('unlocks after a %s failure and permits manual retry', async (mode) => {
    const state = useActionPending();
    const operation = vi.fn(() => {
      if (mode === 'sync') throw new Error('controlled');
      return Promise.reject(new Error('controlled'));
    });
    await expect(state.run('A', operation)).rejects.toThrow('controlled');
    expect(state.isPending('A')).toBe(false);
    await expect(state.run('A', () => 'retried')).resolves.toBe('retried');
    expect(operation).toHaveBeenCalledOnce();
  });

  it('rejects synchronous reentry even inside the operation', async () => {
    const state = useActionPending();
    const duplicate = vi.fn();
    let reentered: Promise<unknown> | undefined;
    const first = state.run('A', () => { reentered = state.run('A', duplicate); return 'ok'; });
    await first;
    expect(reentered).toBe(first);
    expect(duplicate).not.toHaveBeenCalled();
  });

  it('invalidates completion ownership after disposal without retrying writes', async () => {
    const scope = effectScope();
    const state = scope.run(() => useActionPending())!;
    const pending = deferred();
    let isCurrent: (() => boolean) | undefined;
    const execution = state.run('A', async (context) => {
      isCurrent = context.isCurrent;
      await pending.promise;
      return context.isCurrent();
    });
    await Promise.resolve();
    expect(isCurrent?.()).toBe(true);
    scope.stop();
    expect(isCurrent?.()).toBe(false);
    expect(state.isPending('A')).toBe(false);
    const duplicate = vi.fn();
    await state.run('A', duplicate);
    expect(duplicate).not.toHaveBeenCalled();
    pending.resolve();
    expect(await execution).toBe(false);
  });

  it('does not start queued work after its owner was destroyed', async () => {
    const scope = effectScope();
    const state = scope.run(() => useActionPending())!;
    const operation = vi.fn();
    const execution = state.run('A', operation);
    scope.stop();
    await execution;
    expect(operation).not.toHaveBeenCalled();
  });
});
