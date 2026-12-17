# Server list state and paged collection

Import both APIs from the public `@shennong/hooks` root. No automatic query, global watcher or file format dependency is installed.

```ts
import { collectPagedRecords, useServerListState } from '@shennong/hooks';

const list = useServerListState({
  snapshot: (query: { keyword: string }) => ({ ...query }),
  loader: async (query, { signal }) => readList(query, signal),
});
await list.load({ keyword: 'example' });
// Close a reusable view: list.invalidate(); permanently destroy: list.dispose().

const records = await collectPagedRecords({
  pageSize: 100, maxPages: 10, maxRecords: 1000,
  getKey: (record: { key: string }) => record.key,
  readPage: ({ pageIndex, pageSize, signal }) => readPage(pageIndex, pageSize, signal),
  onProgress: ({ loaded, total }) => reportCount(loaded, total),
});
```

Injected reads return `{ rows, total }` for lists and `{ rows, total?, capacity?, done? }` for collections. Snapshot cloning, backend mapping, identities, permissions, messages, applied filters and file creation belong to the consumer.

List loads resolve `loaded` or `ignored`; a current failure clears old records, stores the original error and rejects for consumer handling. Stale/cancelled results are ignored. Dispose prevents later calls. The supplied signal is forwarded by a local AbortController; physical cancellation still depends on the loader.

Collection capacity is the proved actual page capacity, not a guess from requested size. `done` is an explicit backend completion/continuation contract. A known total must stay consistent and be reached exactly; premature done, duplicated keys, early empty pages and unproved short pages reject with `PagedCollectionError`. Missing totals need explicit done or proved capacity. Limits reject rather than truncate. Cancellation rejects with AbortError before/after reads and progress, and never returns partial records. Unknown totals produce count progress, not percentages.
