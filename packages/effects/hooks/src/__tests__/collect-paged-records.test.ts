import { describe, expect, it, vi } from 'vitest';
import { collectPagedRecords, type CollectedPage } from '../collect-paged-records';

function collect(pages: CollectedPage<{ key: string }>[], extra = {}) {
  const readPage = vi.fn().mockImplementation(async ({ pageIndex }) => pages[pageIndex]);
  const pending = collectPagedRecords({ readPage, getKey: (record: { key: string }) => record.key, pageSize: 2, maxPages: 3, maxRecords: 6, ...extra });
  return { pending, readPage };
}

describe('collectPagedRecords', () => {
  it('collects complete pages with injected compound identities and truthful progress', async () => {
    const onProgress = vi.fn();
    const { pending, readPage } = collect([
      { rows: [{ key: '["A",1]' }, { key: '["A",2]' }], total: 3, capacity: 2 },
      { rows: [{ key: '["B",1]' }], total: 3, capacity: 2 },
    ], { onProgress });
    await expect(pending).resolves.toHaveLength(3);
    expect(readPage.mock.calls.map(([context]) => context.pageIndex)).toEqual([0, 1]);
    expect(onProgress.mock.calls).toEqual([[{ loaded: 2, pages: 1, total: 3 }], [{ loaded: 3, pages: 2, total: 3 }]]);
  });

  it('accepts a legitimate empty collection without requesting another page', async () => {
    const { pending, readPage } = collect([{ rows: [], total: 0 }]);
    await expect(pending).resolves.toEqual([]);
    expect(readPage).toHaveBeenCalledOnce();
  });

  it('continues clipped pages only with explicitly proved capacity', async () => {
    const { pending } = collect([{ rows: [{ key: '1' }], total: 2, capacity: 1 }, { rows: [{ key: '2' }], total: 2, capacity: 1 }]);
    await expect(pending).resolves.toEqual([{ key: '1' }, { key: '2' }]);
  });

  it.each([
    [{ rows: [{ key: '1' }], total: 2, capacity: 2 }],
    [{ rows: [], total: 1, capacity: 2 }],
    [{ rows: [{ key: '1' }], total: 2 }],
    [{ rows: [{ key: '1' }] }],
    [{ rows: [{ key: '1' }], total: 2, done: true }],
    [{ rows: [{ key: '1' }], total: 1, done: false }],
    [{ rows: [{ key: '1' }, { key: '2' }], total: 1 }],
  ].map((pages) => ({ pages })))('rejects incomplete or unproved completion: %j', async ({ pages }) => {
    await expect(collect(pages).pending).rejects.toMatchObject({ code: 'incomplete' });
  });

  it.each([
    [{ rows: [{ key: '1' }, { key: '1' }], total: 2, capacity: 2 }],
    [{ rows: [{ key: '1' }, { key: '2' }], total: 4, capacity: 2 }, { rows: [{ key: '1' }, { key: '2' }], total: 4, capacity: 2 }],
  ].map((pages) => ({ pages })))('rejects duplicated identities within and across pages', async ({ pages }) => {
    await expect(collect(pages).pending).rejects.toMatchObject({ code: 'duplicate-key' });
  });

  it.each([-1, 1.5, NaN, Infinity, '2', null])('rejects invalid total %s', async (total) => {
    await expect(collect([{ rows: [], total } as unknown as CollectedPage<{ key: string }>]).pending).rejects.toMatchObject({ code: 'invalid-page' });
  });

  it.each([3, undefined])('rejects changed or disappeared totals', async (total) => {
    await expect(collect([{ rows: [{ key: '1' }, { key: '2' }], total: 4, capacity: 2 }, { rows: [{ key: '3' }], total, capacity: 2 }]).pending).rejects.toMatchObject({ code: 'changed-total' });
  });

  it('supports unknown totals only with a real done/capacity contract', async () => {
    const onProgress = vi.fn();
    await expect(collect([{ rows: [{ key: '1' }], done: false }, { rows: [{ key: '2' }], done: true }], { onProgress }).pending).resolves.toHaveLength(2);
    expect(onProgress.mock.calls[0]?.[0].total).toBeUndefined();
    await expect(collect([{ rows: [{ key: '1' }], capacity: 2 }]).pending).resolves.toHaveLength(1);
  });

  it('rejects malformed rows, identities, capacity and exceeded limits', async () => {
    await expect(collect([{ rows: undefined } as unknown as CollectedPage<{ key: string }>]).pending).rejects.toMatchObject({ code: 'invalid-page' });
    await expect(collect([{ rows: [{ key: '' }], total: 1 }]).pending).rejects.toMatchObject({ code: 'invalid-key' });
    await expect(collect([{ rows: [], capacity: 0 }]).pending).rejects.toMatchObject({ code: 'invalid-page' });
    await expect(collect([{ rows: [], total: 7 }]).pending).rejects.toMatchObject({ code: 'limit' });
    await expect(collect([{ rows: [{ key: '1' }], done: false }], { maxPages: 1 }).pending).rejects.toMatchObject({ code: 'limit' });
    await expect(collect([{ rows: [{ key: '1' }, { key: '2' }], done: false }], { maxRecords: 1 }).pending).rejects.toMatchObject({ code: 'limit' });
  });

  it('never requests with a cancelled signal or continues/returns after in-flight cancellation', async () => {
    const controller = new AbortController(); controller.abort();
    const aborted = collect([{ rows: [], total: 0 }], { signal: controller.signal });
    await expect(aborted.pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(aborted.readPage).not.toHaveBeenCalled();
    const active = new AbortController();
    let finish!: (page: CollectedPage<{ key: string }>) => void;
    const readPage = vi.fn(() => new Promise<CollectedPage<{ key: string }>>((resolve) => { finish = resolve; }));
    const onProgress = vi.fn();
    const pending = collectPagedRecords({ readPage, getKey: (record) => record.key, pageSize: 2, maxPages: 3, maxRecords: 6, signal: active.signal, onProgress });
    active.abort();
    finish({ rows: [{ key: '1' }], total: 1 });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(readPage).toHaveBeenCalledOnce();
    expect(onProgress).not.toHaveBeenCalled();
  });
});
