import { describe, expect, it, vi } from 'vitest';

import {
  createRemoteSelectOption,
  useRemotePagedSelect,
} from '../use-remote-paged-select';

interface OptionRecord {
  id: string;
  name: string;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe('useRemotePagedSelect', () => {
  it('coalesces only same-turn raw input and keeps explicit searches, resets and instances independent', async () => {
    const load = vi.fn().mockResolvedValue({ items: [], totalCount: 0 });
    const create = () => useRemotePagedSelect<OptionRecord>({ load, map: item => createRemoteSelectOption(item.id, item.name) });
    const select = create();
    select.search('中文'); select.search('中文');
    expect(load).toHaveBeenCalledTimes(1);
    select.search(' 中文');
    expect(load).toHaveBeenCalledTimes(2);
    select.search('中文');
    expect(load).toHaveBeenCalledTimes(3);
    create().search('中文');
    expect(load).toHaveBeenCalledTimes(4);
    select.reset(); select.search('中文');
    expect(load).toHaveBeenCalledTimes(5);
    select.invalidate(); select.search('中文');
    expect(load).toHaveBeenCalledTimes(6);
    await select.searchPage('中文');
    expect(load).toHaveBeenCalledTimes(7);
    await Promise.resolve(); select.search('中文');
    expect(load).toHaveBeenCalledTimes(8);
  });

  it('loads pages, removes duplicates, and preserves selected options', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ id: '1', name: 'first' }],
        totalCount: 2,
      })
      .mockResolvedValueOnce({
        items: [
          { id: '1', name: 'duplicate' },
          { id: '2', name: 'second' },
        ],
        totalCount: 2,
      });
    const select = useRemotePagedSelect<OptionRecord>({
      load,
      map: (item) => createRemoteSelectOption(item.id, item.name, item),
      preserve: () => createRemoteSelectOption('selected', 'selected'),
    });

    await select.loadPage(true);
    await select.loadPage();

    expect(select.options.value.map((item) => item.value)).toEqual([
      'selected',
      '1',
      '2',
    ]);
    expect(select.paging.hasMore).toBe(false);
  });

  it('ignores late search results and invalidates requests when closed', async () => {
    const oldRequest = deferred<{
      items: OptionRecord[];
      totalCount: number;
    }>();
    const newRequest = deferred<{
      items: OptionRecord[];
      totalCount: number;
    }>();
    const load = vi
      .fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise);
    const select = useRemotePagedSelect<OptionRecord>({
      load,
      map: (item) => createRemoteSelectOption(item.id, item.name, item),
    });

    const oldSearch = select.searchPage('old');
    const newSearch = select.searchPage('new');
    newRequest.resolve({ items: [{ id: 'new', name: 'new' }], totalCount: 1 });
    await newSearch;
    oldRequest.resolve({ items: [{ id: 'old', name: 'old' }], totalCount: 1 });
    await oldSearch;
    expect(select.options.value.map((item) => item.value)).toEqual(['new']);

    const closingRequest = deferred<{
      items: OptionRecord[];
      totalCount: number;
    }>();
    load.mockReturnValueOnce(closingRequest.promise);
    const pending = select.searchPage('closing');
    select.invalidate();
    closingRequest.resolve({
      items: [{ id: 'closed', name: 'closed' }],
      totalCount: 1,
    });
    await pending;
    expect(select.options.value).toEqual([]);
  });

  it('reports a load error and retries the same page explicitly', async () => {
    const onError = vi.fn();
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({
        items: [{ id: '1', name: 'recovered' }],
        totalCount: 1,
      });
    const select = useRemotePagedSelect<OptionRecord>({
      load,
      map: (item) => createRemoteSelectOption(item.id, item.name, item),
      onError,
    });

    await expect(select.loadPage(true)).rejects.toThrow('failed');
    expect(onError).toHaveBeenCalledOnce();
    expect(select.error.value).toBeInstanceOf(Error);

    await select.retry();
    expect(load).toHaveBeenLastCalledWith('', 0, 20);
    expect(select.error.value).toBeUndefined();
    expect(select.options.value[0]?.label).toBe('recovered');
  });
});
