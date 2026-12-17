# Paged export consumption

`collectPagedRecords` retains its complete-array return contract. Use the optional
`consumePagedRecords` API to wait for each validated page to be consumed, or
`iteratePagedRecordPages` to feed an asynchronous row source. Neither API prefetches
the next page while the current consumer is processing it.

```ts
import { iteratePagedRecordPages } from '@shennong/hooks';

async function* exportRows() {
  for await (const batch of iteratePagedRecordPages({
    readPage,
    getKey: (record) => record.key,
    pageSize: 500,
    maxPages: 200,
    maxRecords: 100_000,
    signal,
    onProgress,
  })) {
    for (const record of batch.rows) {
      yield [record.key, record.label];
    }
  }
}
```

The caller owns query snapshots, the API call, row conversion, and explicit limits.
The provider returns neutral `rows`, optional `total`, `totalPages`, `capacity` and
`done`. `totalPages` must be a stable nonnegative integer; it is not inferred from a
stale list or silently recomputed with a different page size. Zero pages is valid
only for an empty result. Completion must agree with every supplied total/done
contract. Unknown totals stay unknown.

`consumePagedRecords` resolves with counts, not records. `onProgress` is called only
after the consumer finishes the validated page. The iterator yields that page's
verified counts and notifies `onProgress` when the caller resumes it. Cancellation,
invalid pages, duplicate keys, changed totals and incomplete results throw. The
caller must discard any partial output when iteration/consumption fails and only
finalize the file after successful completion.

Record objects are not collected by the incremental APIs, but the identity set is
retained to detect cross-page duplicates. An eventual Blob writer also retains its
output bytes. This is not constant-memory or direct-to-disk export, and an unchanged
legacy collector does not gain these memory properties merely by upgrading.
