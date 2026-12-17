# Incremental XLSX writing

`generateXlsxWorkbookFromRows` is an optional export from `@shennong/plugins/office`.
The existing `generateXlsxWorkbook` array contract and its limits remain unchanged.

```ts
import { generateXlsxWorkbookFromRows } from '@shennong/plugins/office';

async function* createRows() {
  yield ['Identifier', 'Name'];
  for await (const page of readPages()) {
    for (const record of page.rows) yield [record.id, record.name];
  }
}

const blob = await generateXlsxWorkbookFromRows({
  sheets: [{ name: 'Records', rows: createRows() }],
}, {
  signal,
  onProgress: ({ generatedRows, generatedCells }) => {
    showWrittenCounts(generatedRows, generatedCells);
  },
});
```

`readPages`, `signal` and `showWrittenCounts` are caller-provided values. A caller
may use `iteratePagedRecordPages` from `@shennong/hooks` as its page source; this
writer does not own pagination, business queries or field mapping. No business
page is automatically switched to this optional API.

Rows may be supplied by an `Iterable` or `AsyncIterable`. They are serialized and
compressed as they arrive, without retaining all rows or a complete worksheet
XML string. The source is pulled in order, with no prefetch or background worker.
Progress reports actual serialized row/cell counts, including caller-supplied
headers and totals; it does not invent a percentage for an unknown total.

The result remains a browser `Blob`: compressed output chunks and the completed
file still use memory. Passing a caller-owned full array cannot release that
array. This is not disk streaming or proof of a particular 100,000-row runtime.

The existing upper budgets remain: 20 sheets, 100,001 rows per sheet, 256 columns,
4,000,000 cells across sheets, 32,767 characters per text cell, 256 MiB expanded
XML and 64 MiB ZIP output. Overrides may only lower these limits. Strings remain
inline text, including formula-like values and leading-zero identifiers; invalid
XML, unsupported values, dates, names and widths are rejected as before.

The signal is checked before/after each source pull and between bounded writing
batches. A pending source pull is raced with cancellation; iterator cleanup is
requested without waiting indefinitely for an uncooperative producer. Producers
must also forward the signal into their own requests. Source failures, callbacks,
budget failures and cancellation terminate the ZIP and discard output chunks;
they do not return a partial successful file.
