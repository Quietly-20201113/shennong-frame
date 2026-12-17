import { ref, shallowRef } from 'vue';

export interface ServerListResult<RecordType> {
  rows: RecordType[];
  total: number;
}

export interface ServerListStateOptions<QueryType, RecordType> {
  loader: (query: QueryType, context: { signal: AbortSignal }) => Promise<ServerListResult<RecordType>>;
  snapshot: (query: QueryType) => QueryType;
}

export function useServerListState<QueryType, RecordType>(
  options: ServerListStateOptions<QueryType, RecordType>,
) {
  const rows = shallowRef<RecordType[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const error = shallowRef<unknown>();
  let revision = 0;
  let isDisposed = false;
  let activeController: AbortController | undefined;

  function invalidate() {
    revision += 1;
    activeController?.abort();
    activeController = undefined;
    loading.value = false;
  }

  function dispose() {
    isDisposed = true;
    invalidate();
  }

  async function load(query: QueryType, context: { signal?: AbortSignal } = {}): Promise<'ignored' | 'loaded'> {
    if (isDisposed || context.signal?.aborted) return 'ignored';
    invalidate();
    const requestRevision = revision;
    const controller = new AbortController();
    activeController = controller;
    const isCurrent = () => !isDisposed && requestRevision === revision && !controller.signal.aborted;
    const cancel = () => { if (isCurrent()) invalidate(); };
    context.signal?.addEventListener('abort', cancel, { once: true });
    loading.value = true;
    error.value = undefined;
    try {
      const result = await options.loader(options.snapshot(query), { signal: controller.signal });
      if (!isCurrent()) return 'ignored';
      rows.value = result.rows;
      total.value = result.total;
      return 'loaded';
    } catch (caughtError) {
      if (!isCurrent()) return 'ignored';
      rows.value = [];
      total.value = 0;
      error.value = caughtError;
      throw caughtError;
    } finally {
      context.signal?.removeEventListener('abort', cancel);
      if (isCurrent()) {
        loading.value = false;
        activeController = undefined;
      }
    }
  }

  return { dispose, error, invalidate, load, loading, rows, total };
}
