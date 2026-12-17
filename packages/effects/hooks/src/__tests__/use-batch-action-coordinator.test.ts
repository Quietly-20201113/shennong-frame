import { describe, expect, it, vi } from 'vitest';

import { useBatchActionCoordinator } from '../use-batch-action-coordinator';

interface BatchRecord {
  id: string;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe('useBatchActionCoordinator', () => {
  it('clears selection after all selected records succeed', async () => {
    const coordinator = useBatchActionCoordinator<BatchRecord, string>({
      getKey: (item) => item.id,
    });
    coordinator.setSelection(['1', '2'], [{ id: '1' }, { id: '2' }]);

    const summary = await coordinator.execute(async (item) => item.id);

    expect(summary).toMatchObject({ total: 2 });
    expect(summary.results).toEqual(['1', '2']);
    expect(summary.failures).toEqual([]);
    expect(coordinator.selectedKeys.value).toEqual([]);
    expect(coordinator.isExecuting.value).toBe(false);
  });

  it('retains only failed records for an explicit retry', async () => {
    const coordinator = useBatchActionCoordinator<BatchRecord, string>({
      getKey: (item) => item.id,
    });
    coordinator.setSelection(['1', '2'], [{ id: '1' }, { id: '2' }]);

    const summary = await coordinator.execute(async (item) => {
      if (item.id === '2') throw new Error('failed');
      return item.id;
    });

    expect(summary.succeeded).toEqual([{ id: '1' }]);
    expect(summary.failures).toHaveLength(1);
    expect(coordinator.selectedKeys.value).toEqual(['2']);
    expect(coordinator.selectedItems.value).toEqual([{ id: '2' }]);
  });

  it('returns the active execution instead of submitting twice', async () => {
    const pending = deferred<string>();
    const run = vi.fn(() => pending.promise);
    const coordinator = useBatchActionCoordinator<BatchRecord, string>({
      getKey: (item) => item.id,
    });
    coordinator.setSelection(['1'], [{ id: '1' }]);

    const first = coordinator.execute(run);
    const duplicate = coordinator.execute(run);
    await Promise.resolve();
    expect(first).toBe(duplicate);
    expect(run).toHaveBeenCalledOnce();
    expect(coordinator.isExecuting.value).toBe(true);

    pending.resolve('done');
    await first;
    expect(coordinator.isExecuting.value).toBe(false);
  });
});
