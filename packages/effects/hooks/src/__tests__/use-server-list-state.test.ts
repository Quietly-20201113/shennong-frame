import { describe, expect, it, vi } from 'vitest';

import { useServerListState } from '../use-server-list-state';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((next, fail) => { resolve = next; reject = fail; });
  return { promise, reject, resolve };
}

describe('useServerListState', () => {
  it('does not load automatically and freezes the injected query snapshot', async () => {
    const pending = deferred<{ rows: string[]; total: number }>();
    const loader = vi.fn((_query: { filters: string[] }) => pending.promise);
    const state = useServerListState({ loader, snapshot: (query: { filters: string[] }) => ({ filters: [...query.filters] }) });
    expect(loader).not.toHaveBeenCalled();
    const query = { filters: ['first'] };
    const loading = state.load(query);
    query.filters.push('draft');
    expect(loader.mock.calls[0]?.[0]).toEqual({ filters: ['first'] });
    pending.resolve({ rows: ['first'], total: 1 });
    await expect(loading).resolves.toBe('loaded');
    expect(state.rows.value).toEqual(['first']);
  });

  it.each(['success', 'failure'])('ignores stale %s and its finally while a newer request is pending', async (outcome) => {
    const first = deferred<{ rows: string[]; total: number }>();
    const second = deferred<{ rows: string[]; total: number }>();
    const loader = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const state = useServerListState({ loader, snapshot: (query: string) => query });
    const oldLoad = state.load('old');
    const newLoad = state.load('new');
    if (outcome === 'success') first.resolve({ rows: ['old'], total: 99 });
    else first.reject(new Error('old failure'));
    await expect(oldLoad).resolves.toBe('ignored');
    expect(state.loading.value).toBe(true);
    expect(state.error.value).toBeUndefined();
    second.resolve({ rows: ['new'], total: 1 });
    await newLoad;
    expect(state.rows.value).toEqual(['new']);
    expect(state.total.value).toBe(1);
    expect(state.loading.value).toBe(false);
  });

  it('exposes raw failures and clears old records, permitting explicit retry', async () => {
    const failure = new Error('failed');
    const loader = vi.fn().mockResolvedValueOnce({ rows: ['old'], total: 1 }).mockRejectedValueOnce(failure).mockResolvedValueOnce({ rows: ['retry'], total: 1 });
    const state = useServerListState({ loader, snapshot: (query: string) => query });
    await state.load('first');
    await expect(state.load('failed')).rejects.toBe(failure);
    expect(state.error.value).toBe(failure);
    expect(state.rows.value).toEqual([]);
    expect(state.total.value).toBe(0);
    await state.load('retry');
    expect(state.error.value).toBeUndefined();
    expect(state.rows.value).toEqual(['retry']);
  });

  it('invalidates close/reopen and permanently stops after dispose', async () => {
    const pending = deferred<{ rows: string[]; total: number }>();
    const loader = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ rows: ['reopened'], total: 1 });
    const state = useServerListState({ loader, snapshot: (query: string) => query });
    const closing = state.load('closing');
    state.invalidate();
    await state.load('reopened');
    pending.resolve({ rows: ['closed'], total: 5 });
    await expect(closing).resolves.toBe('ignored');
    expect(state.rows.value).toEqual(['reopened']);
    state.dispose();
    await expect(state.load('disposed')).resolves.toBe('ignored');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('does not request with an aborted signal and logically rejects late cancelled results', async () => {
    const pending = deferred<{ rows: string[]; total: number }>();
    const loader = vi.fn(() => pending.promise);
    const state = useServerListState({ loader, snapshot: (query: string) => query });
    const aborted = new AbortController(); aborted.abort();
    await expect(state.load('aborted', { signal: aborted.signal })).resolves.toBe('ignored');
    expect(loader).not.toHaveBeenCalled();
    const controller = new AbortController();
    const loading = state.load('cancel', { signal: controller.signal });
    controller.abort();
    expect(state.loading.value).toBe(false);
    pending.resolve({ rows: ['cancelled'], total: 1 });
    await expect(loading).resolves.toBe('ignored');
    expect(state.rows.value).toEqual([]);
  });
});
