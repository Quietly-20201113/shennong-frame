import { describe, expect, it, vi } from 'vitest';

import {
  consumePagedRecords,
  iteratePagedRecordPages,
  type CollectedPage,
  type PagedCollectionOptions,
} from '../collect-paged-records';

type Item = { key: string };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => { resolve = finish; });
  return { promise, resolve };
}

function createOptions(pages: CollectedPage<Item>[]) {
  const readPage = vi.fn(async ({ pageIndex }: { pageIndex: number }) => pages[pageIndex]!);
  const options: PagedCollectionOptions<Item> = {
    readPage,
    getKey: (item) => item.key,
    pageSize: 2,
    maxPages: 3,
    maxRecords: 6,
  };
  return { options, readPage };
}

const COMPLETE_PAGES: CollectedPage<Item>[] = [
  { rows: [{ key: 'A' }, { key: 'B' }], total: 3, totalPages: 2, capacity: 2 },
  { rows: [{ key: 'C' }], total: 3, totalPages: 2, capacity: 2 },
];

describe('consumePagedRecords', () => {
  it('waits for page consumption before querying the next page and returns only counts', async () => {
    const { options, readPage } = createOptions(COMPLETE_PAGES);
    const started = deferred();
    const release = deferred();
    const onProgress = vi.fn();
    const consumed: string[][] = [];
    const pending = consumePagedRecords({
      ...options,
      onProgress,
      async consumePage(rows, progress) {
        consumed.push(rows.map((row) => row.key));
        if (progress.pages === 1) {
          started.resolve();
          await release.promise;
        }
      },
    });
    await started.promise;
    expect(readPage).toHaveBeenCalledOnce();
    expect(onProgress).not.toHaveBeenCalled();
    release.resolve();
    await expect(pending).resolves.toEqual({ loaded: 3, pages: 2, total: 3, totalPages: 2 });
    expect(consumed).toEqual([['A', 'B'], ['C']]);
    expect(readPage.mock.calls.map(([context]) => context.pageIndex)).toEqual([0, 1]);
    expect(onProgress.mock.calls.map(([progress]) => progress)).toEqual([
      { loaded: 2, pages: 1, total: 3, totalPages: 2 },
      { loaded: 3, pages: 2, total: 3, totalPages: 2 },
    ]);
  });

  it('supports a total-page contract without fabricating a total-record count', async () => {
    const { options } = createOptions([
      { rows: [{ key: 'A' }], totalPages: 2 },
      { rows: [{ key: 'B' }], totalPages: 2 },
    ]);
    const consumePage = vi.fn();
    await expect(consumePagedRecords({ ...options, consumePage })).resolves.toEqual({
      loaded: 2, pages: 2, total: undefined, totalPages: 2,
    });
    expect(consumePage).toHaveBeenCalledTimes(2);
  });

  it('accepts an explicit empty result without reporting 1 of 0 completed pages', async () => {
    const { options, readPage } = createOptions([{ rows: [], total: 0, totalPages: 0 }]);
    const consumePage = vi.fn();
    await expect(consumePagedRecords({ ...options, consumePage })).resolves.toEqual({
      loaded: 0, pages: 0, total: 0, totalPages: 0,
    });
    expect(readPage).toHaveBeenCalledOnce();
    expect(consumePage).toHaveBeenCalledWith([], { loaded: 0, pages: 0, total: 0, totalPages: 0 });
  });

  it('does not continue or publish completion after the consumer fails', async () => {
    const { options, readPage } = createOptions(COMPLETE_PAGES);
    const onProgress = vi.fn();
    const failure = new Error('writer rejected the current page');
    const consumePage = vi.fn(async () => { throw failure; });
    await expect(consumePagedRecords({ ...options, consumePage, onProgress })).rejects.toBe(failure);
    expect(readPage).toHaveBeenCalledOnce();
    expect(onProgress).not.toHaveBeenCalled();
  });

  it('forwards cancellation and does not query another page after cancellation during consumption', async () => {
    const { options, readPage } = createOptions(COMPLETE_PAGES);
    const controller = new AbortController();
    const onProgress = vi.fn();
    await expect(consumePagedRecords({
      ...options,
      signal: controller.signal,
      onProgress,
      consumePage() { controller.abort(); },
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(readPage).toHaveBeenCalledExactlyOnceWith({ pageIndex: 0, pageSize: 2, signal: controller.signal });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it.each([
    { pages: [{ rows: [], totalPages: -1 }], code: 'invalid-page' },
    { pages: [{ rows: [], totalPages: 1.5 }], code: 'invalid-page' },
    { pages: [{ rows: [], totalPages: 4 }], code: 'limit' },
    { pages: [{ rows: [{ key: 'A' }], totalPages: 0 }], code: 'incomplete' },
    { pages: [{ rows: [{ key: 'A' }], total: 1, totalPages: 2 }], code: 'incomplete' },
    { pages: [{ rows: [{ key: 'A' }], total: 2, totalPages: 1 }], code: 'incomplete' },
    { pages: [{ rows: [], totalPages: 2 }], code: 'incomplete' },
  ] satisfies { pages: CollectedPage<Item>[]; code: string }[])(
    'rejects invalid or inconsistent page metadata before consumption: $code',
    async ({ pages, code }) => {
      const { options } = createOptions(pages);
      const consumePage = vi.fn();
      await expect(consumePagedRecords({ ...options, consumePage })).rejects.toMatchObject({ code });
      expect(consumePage).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, 3])('rejects disappeared or changed page totals: %s', async (totalPages) => {
    const { options } = createOptions([
      COMPLETE_PAGES[0]!,
      { rows: [{ key: 'C' }], total: 3, totalPages, capacity: 2 },
    ]);
    const consumePage = vi.fn();
    await expect(consumePagedRecords({ ...options, consumePage })).rejects.toMatchObject({ code: 'changed-total' });
    expect(consumePage).toHaveBeenCalledOnce();
  });

  it('does not disguise cross-page duplicate identities by deduplicating output', async () => {
    const { options } = createOptions([
      COMPLETE_PAGES[0]!,
      { rows: [{ key: 'B' }], total: 3, totalPages: 2, capacity: 2 },
    ]);
    const consumePage = vi.fn();
    await expect(consumePagedRecords({ ...options, consumePage })).rejects.toMatchObject({ code: 'duplicate-key' });
    expect(consumePage).toHaveBeenCalledOnce();
  });

  it('rejects an early done flag that contradicts the declared total pages before consuming anything', async () => {
    const { options, readPage } = createOptions([
      { rows: [{ key: 'A' }], totalPages: 2, done: true },
      { rows: [{ key: 'B' }], totalPages: 2, done: true },
    ]);
    const consumePage = vi.fn();
    const onProgress = vi.fn();
    await expect(consumePagedRecords({ ...options, consumePage, onProgress })).rejects.toMatchObject({ code: 'incomplete' });
    expect(readPage).toHaveBeenCalledOnce();
    expect(consumePage).not.toHaveBeenCalled();
    expect(onProgress).not.toHaveBeenCalled();
  });
});

describe('iteratePagedRecordPages', () => {
  it('is lazy and permits a row writer to stop without prefetching another page', async () => {
    const { options, readPage } = createOptions(COMPLETE_PAGES);
    const iterator = iteratePagedRecordPages(options);
    expect(readPage).not.toHaveBeenCalled();
    await expect(iterator.next()).resolves.toEqual({ done: false, value: {
      rows: COMPLETE_PAGES[0]!.rows,
      progress: { loaded: 2, pages: 1, total: 3, totalPages: 2 },
    } });
    expect(readPage).toHaveBeenCalledOnce();
    await iterator.return();
    await expect(iterator.next()).resolves.toEqual({ done: true, value: undefined });
    expect(readPage).toHaveBeenCalledOnce();
  });

  it('throws before the first request when already cancelled', async () => {
    const { options, readPage } = createOptions(COMPLETE_PAGES);
    const controller = new AbortController();
    controller.abort();
    const iterator = iteratePagedRecordPages({ ...options, signal: controller.signal });
    await expect(iterator.next()).rejects.toMatchObject({ name: 'AbortError' });
    expect(readPage).not.toHaveBeenCalled();
  });
});
