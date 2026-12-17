import { reactive, ref, shallowRef } from 'vue';

export type RemoteSelectValue = number | string;

export interface RemoteSelectOption<
  RecordType,
  ValueType extends RemoteSelectValue = RemoteSelectValue,
> {
  label: string;
  raw?: RecordType;
  value: ValueType;
}

export interface RemoteSelectPage<RecordType> {
  items?: RecordType[];
  totalCount?: unknown;
}

export interface RemoteSelectPagingState {
  hasMore: boolean;
  keyword: string;
  loadedCount: number;
  loading: boolean;
  pageIndex: number;
  revision: number;
}

export interface UseRemotePagedSelectOptions<
  RecordType,
  ValueType extends RemoteSelectValue = RemoteSelectValue,
> {
  bottomThreshold?: number;
  load: (
    keyword: string,
    pageIndex: number,
    pageSize: number,
  ) => Promise<RemoteSelectPage<RecordType>>;
  map: (item: RecordType) => RemoteSelectOption<RecordType, ValueType>;
  onError?: (error: unknown) => void;
  pageSize?: number;
  preserve?: () =>
    | Array<RemoteSelectOption<RecordType, ValueType>>
    | RemoteSelectOption<RecordType, ValueType>
    | undefined;
}

const DEFAULT_PAGE_SIZE = 20;
const DEFAULT_BOTTOM_THRESHOLD = 24;

function createPagingState(): RemoteSelectPagingState {
  return {
    hasMore: true,
    keyword: '',
    loadedCount: 0,
    loading: false,
    pageIndex: 0,
    revision: 0,
  };
}

function optionKey(value: RemoteSelectValue): string {
  return String(value);
}

function mergeUniqueOptions<RecordType, ValueType extends RemoteSelectValue>(
  current: Array<RemoteSelectOption<RecordType, ValueType>>,
  additions: Array<RemoteSelectOption<RecordType, ValueType>>,
) {
  const existingKeys = new Set(
    current.map((option) => optionKey(option.value)),
  );
  return [
    ...current,
    ...additions.filter((option) => {
      const key = optionKey(option.value);
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    }),
  ];
}

export function createRemoteSelectOption<
  RecordType,
  ValueType extends RemoteSelectValue = RemoteSelectValue,
>(
  value: ValueType,
  label: string,
  raw?: RecordType,
): RemoteSelectOption<RecordType, ValueType> {
  return { label, raw, value };
}

export function reachedRemoteSelectPopupBottom(
  event: Event,
  threshold = DEFAULT_BOTTOM_THRESHOLD,
): boolean {
  const target = event.target as HTMLElement | null;
  return Boolean(
    target &&
    target.scrollTop + target.clientHeight >= target.scrollHeight - threshold,
  );
}

export function useRemotePagedSelect<
  RecordType,
  ValueType extends RemoteSelectValue = RemoteSelectValue,
>(config: UseRemotePagedSelectOptions<RecordType, ValueType>) {
  const options = shallowRef<Array<RemoteSelectOption<RecordType, ValueType>>>(
    [],
  );
  const paging = reactive<RemoteSelectPagingState>(createPagingState());
  const error = ref<unknown>();
  const pageSize = config.pageSize ?? DEFAULT_PAGE_SIZE;
  let inputSearch: { keyword: string; revision: number } | undefined;

  function preserveCurrentOptions() {
    const preserved = config.preserve?.();
    const preservedOptions = Array.isArray(preserved)
      ? preserved
      : preserved
        ? [preserved]
        : [];
    options.value = mergeUniqueOptions(
      preservedOptions.toReversed(),
      options.value,
    );
  }

  function resetPaging() {
    paging.pageIndex = 0;
    paging.loadedCount = 0;
    paging.hasMore = true;
  }

  function invalidate() {
    inputSearch = undefined;
    paging.revision += 1;
    paging.loading = false;
  }

  async function loadPage(resetPage = false) {
    if (paging.loading || (!resetPage && !paging.hasMore)) return;
    if (resetPage) {
      resetPaging();
      options.value = [];
    }

    const revision = ++paging.revision;
    paging.loading = true;
    error.value = undefined;
    try {
      const result = await config.load(
        paging.keyword,
        paging.pageIndex,
        pageSize,
      );
      if (revision !== paging.revision) return;

      const nextItems = result.items ?? [];
      options.value = mergeUniqueOptions(
        options.value,
        nextItems.map(config.map),
      );
      paging.pageIndex += 1;
      paging.loadedCount += nextItems.length;
      const totalCount = Number(result.totalCount);
      paging.hasMore = Number.isFinite(totalCount)
        ? paging.loadedCount < totalCount
        : nextItems.length >= pageSize;
      preserveCurrentOptions();
    } catch (caughtError) {
      if (revision !== paging.revision) return;
      error.value = caughtError;
      config.onError?.(caughtError);
      throw caughtError;
    } finally {
      if (revision === paging.revision) paging.loading = false;
    }
  }

  async function searchPage(keyword: string) {
    invalidate();
    paging.keyword = keyword.trim();
    await loadPage(true);
  }

  function search(keyword: string) {
    // Composition-end may emit search and a synthetic input before Vue updates.
    if (inputSearch?.keyword === keyword && inputSearch.revision === paging.revision) return;
    void searchPage(keyword).catch(() => undefined);
    const current = { keyword, revision: paging.revision };
    inputSearch = current;
    queueMicrotask(() => { if (inputSearch === current) inputSearch = undefined; });
  }

  function scroll(event: Event) {
    if (
      reachedRemoteSelectPopupBottom(
        event,
        config.bottomThreshold ?? DEFAULT_BOTTOM_THRESHOLD,
      )
    ) {
      void loadPage().catch(() => undefined);
    }
  }

  function reset() {
    invalidate();
    paging.keyword = '';
    resetPaging();
    options.value = [];
    error.value = undefined;
  }

  function retry() {
    return loadPage(false);
  }

  return {
    error,
    invalidate,
    loadPage,
    options,
    paging,
    reset,
    retry,
    scroll,
    search,
    searchPage,
  };
}
