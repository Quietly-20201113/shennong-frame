# Bounded XLSX reading

## Optional generation and import compatibility (2026-10-20)

`generateXlsxWorkbook({ sheets: [{ name, rows, widths? }] }, { signal?, limits? })`
returns an XLSX Blob. Cells are strings, finite numbers, booleans, UTC Dates or
null. Strings remain literal text, including leading zeros and formula-like
input. Sheet names are unique (case insensitive); XML-invalid text rejects.
Defaults: 20 sheets, 100001 rows per sheet, 256 columns, 4000000 cells total,
32767 UTF-16 units per string, 256 MiB generated XML and 64 MiB zipped output.
Overrides only tighten limits. Cancellation is checked between sheets and every
128 rows and before returning; synchronous compression may finish after abort.
Dates use the 1900 epoch, including its leap-day correction. Empty cells are null.
This is a value-matrix writer: no formulas, macros, links, images or user HTML.

## Optional image workbook generation (2026-12-12)

`generateImageXlsxWorkbook({ sheets: [{ name, images, rows?, rowHeightsPt?, columnWidths?, cellFill? }] }, { signal?, limits? })`
returns an XLSX Blob through the same optional `@shennong/plugins/office` entry.
Each image has `bytes: Uint8Array`, `format: 'png' | 'jpeg'`, a zero-based
`anchor: { row, column }`, positive `widthPx`/`heightPx`, and optional plain `alt`.
Display sizes are pixels; row heights are points (positive, at most 409.5), with
null retaining the default. Column widths use the existing Excel character-width
units (positive, at most 255). Omitted/empty rows are supported; image anchors and
explicit heights create the necessary blank worksheet rows. Images are embedded
unchanged using internal OOXML drawing/media relationships and one-cell anchors.
Optional `cellFill` is exactly six RGB hexadecimal characters. Its solid fill
applies only to explicitly declared row cells (including nulls) and image anchor
cells, retaining date formats and literal values; it does not fill intermediate
columns, height-only blank rows or the entire worksheet. Fill metadata across
the workbook is also bounded by `maxCells`. Without this option, cells retain
the original no-fill behavior, including other sheets in the same workbook.
No URL, network, HTML, formula, external link or automatic download is involved.

This separate opt-in writer preserves `generateXlsxWorkbook` and all its defaults.
Its independent defaults retain the value writer's sheet/row/column/cell/text
budgets, with 64 MiB combined uncompressed parts and 64 MiB zipped output. Image
budgets are 512 total images, 8 MiB per image, 32 MiB total image bytes, 16777216
pixels per image and 67108864 total pixels. Overrides only tighten. Coordinates
must fit its row/column budgets; display dimensions are at most 32767 pixels.
Header dimensions are checked before real decoding, then decoded per-image and
total pixel counts are checked again. PNG checksums and complete JPEG decoding
reuse the existing raster validator and require browser `createImageBitmap`.
The readonly, frozen `DEFAULT_IMAGE_XLSX_LIMITS` is exported from Office so callers
can reject an excessive image count/known total pixel plan before encoding and
check each generated buffer against the same byte budgets, without copying
defaults or truncating the requested workbook. It never changes value-writer
defaults; per-call tightening does not mutate the public constant.

All arrays, dates, coordinates and bytes are snapshotted before the first await;
the operation also captures its original AbortSignal when mutable options are reused.
Decoded bitmaps are closed. Cancellation is checked around decoding, value
generation, between images and before returning; synchronous ZIP work may finish
but cannot return stale output. The bounded value ZIP is decompressed to add
drawings and recompressed, so temporary ZIP, parts and byte snapshots can coexist;
these are input/retention budgets, not a hard peak-memory or CPU guarantee.
Empty images produce a value-only workbook. ExcelJS readback and OOXML tests are
separate from real Excel/WPS/device acceptance, which remains unverified.

`readSpreadsheetWorkbook(buffer, options)` returns each sheet's raw `rows` and
`formattedRows`. It accepts ordinary XLSX through the existing ZIP/XML preflight
and BIFF8 XLS through a compound-container/record preflight. Other formats,
encrypted books, macro/chart streams and embedded compound content reject.
The existing XLSX reader remains available with its original return contract.
An unused SheetJS XLSB default declaration is permitted only when no binary part
exists; actual macro/binary content keeps rejecting. SheetJS 0.20.3 is pinned to
its official CDN tarball and loaded only for this operation. Raw quantities,
formatted identifiers and dates are separate so callers can choose per field.
No formula executes and no external link is fetched. Formula caches and errors
follow the same fail-closed policy. Input is snapshotted; limits/cancellation use
the existing read options. CFB and spreadsheet engines execute synchronously;
bounded input/retained output does not constitute a hard peak-memory or CPU cap.

Local candidate: `5.7.6-office-roundtrip.20261020.1`; rollback consumer version:
`5.7.5-maps.20261017.1`. Local registry verification advances only to VALIDATING.
Real Excel/WPS opening, device acceptance and shared registry publication remain
separate gates. The framework source change belongs to the approved procurement
OPSX; no business field, URL, dictionary or DTO is included here.

```ts
const { readXlsxWorkbook } = await import('@shennong/plugins/office');
const workbook = await readXlsxWorkbook(buffer, { signal });
```

The input is an ArrayBuffer. Validate File.size before calling arrayBuffer in the application. Public XlsxWorkbook, XlsxCellValue, XlsxReadOptions and XlsxReadLimits are business-neutral. Workbook sheet order is preserved (not worksheet ID 1); every sheet is checked. Values are string, finite number, boolean, valid Date or null. Internal empty positions remain null; trailing style-only cells do not increase output. Merge slaves do not duplicate the master, rich text is concatenated, and hyperlinks return display text without network activity.

Formula caches preserve 0, false and empty text. Missing/invalid caches and error cells reject the whole book; formulas are never evaluated. Dates have UTC calendar semantics, including time fractions. The fictional 1900 serial day 60 and its fractions reject; serials 1/59/61 and the 1904 epoch are tested independently. Applications should use UTC calendar fields, not local formatting that can change the date.

Numeric values and formula caches must use finite decimal/scientific XLSX syntax; hexadecimal, binary, octal, surrounding whitespace and nonfinite values reject before engine allocation. Explicit t=d values and caches accept only valid UTC YYYY-MM-DDTHH:mm:ss[.SSS]Z dates (years 0001–9999, optional one to three fractional digits). Calendar normalization, local/offset timestamps and higher precision reject deliberately. Explicit dates are decoded from validated XML instead of the engine's numeric fallback. Sheet names with whitespace, caret or apostrophe must be safely quoted in named ranges; doubled apostrophes are supported. Unquoted ambiguous names and leading/trailing whitespace on any raw range segment reject before the engine can expand a different range; preflight never trims or rewrites the engine's input.

ExcelJS is pinned to 4.4.0, fflate to 0.8.2; both load only inside the optional operation. Reading selects the official unminified browser distribution `exceljs/dist/exceljs.js`: the current ES2015 lowering loses unbraced for-await bodies in the minified distribution. The application compatibility target remains ES2015; the same-tar Chromium gate explicitly builds for that target. This is not a global target override or a dependency patch. ExcelJS uses browser document mode, not a streaming reader. This batch does not generate XLSX, preview documents, accept XLS, macros, encryption, ZIP64, divided archives or unsupported compression. Worksheet parts must use the ordinary sheetN.xml convention supported by the selected engine. Sheet IDs above 65535 reject before the engine can create its ID-indexed array.

Ordinary printerSettingsN.bin parts are not macros. Only the standard xl/printerSettings path, the exact printer-settings content type (Default or Override), and an internal worksheet printerSettings relationship are allowed. The opaque payload is ignored rather than rendered, executed or returned, and still passes the same ZIP integrity and expansion budgets. Other .bin parts are explicitly unsupported, not misreported as macros. This is not general binary-document support.

The defaults are input 10 MiB, retained actual expansion 64 MiB total / 16 MiB per entry, 512 ZIP entries, 20 sheets, 10001 rows / 256 columns per sheet, 500000 dense output cells, 256 merges per sheet / 1024 total, 256 defined names / 512 name ranges, 256 validation ranges per sheet / 1024 total and 500000 combined named/validation area cells. Overrides must be positive integers and can only tighten. The existing maxCells also independently bounds all physical source cells across the workbook, including style-only cells, before retaining them or loading ExcelJS; it does not expand the output to trailing styles. Merge areas remain bounded by the output matrix and merge counts, not counted as named/validation metadata. Style-only coordinates, column metadata, merges, names and validation ranges are checked before engine loading. Entire rows/columns, indeterminate named expressions, duplicate coordinates, overlapping merges and unsupported namespaces reject; limits are not silent truncation.

The input is snapshotted before awaits. Local/central ZIP headers, extents, descriptors, actual length and CRC are checked. Public Unzip/UnzipInflate receives at most 1024 bytes per feed; actual output is checked before retaining each callback chunk. fflate may allocate a larger temporary chunk before the callback, so these are retention budgets, not maximum-memory guarantees. Counterexamples record actual chunk sizes, feed counts and elapsed time. XML custom entities/DOCTYPE are rejected. Cancellation is checked during bounded feeds, between sheets and every 128 output rows; engine CPU work may finish but stale output is not returned.

From the framework root:

```sh
pnpm --filter @shennong/plugins run verify:xlsx <installed-5.7.2-office-word.20261009.1-directory>
```

The eight-stage fail-stop chain runs full plugin types, gate counterexamples, XLSX and frozen Word tests, aggregate build, isolated office build, actual pack, exact installed baseline/export/JS/CSS/public declaration checks, then same-tar isolated Chromium XLSX reading in UTC/Shanghai/Los_Angeles plus actual Word PNG/JPEG generation. Receipts bind tar SHA256 and every extracted file before and after the browser. No script publishes. Candidate 5.7.3-office-xlsx.20261009.2 requires independent audit before the main task publishes the unique tar to localhost and installs it; the published .1 is never overwritten. Rollback is the exact Word baseline; app mapping, filenames, validation and business DTOs remain outside this package.

References: [ExcelJS 4.4.0 loading](https://github.com/exceljs/exceljs/blob/v4.4.0/lib/xlsx/xlsx.js), [cell caches](https://github.com/exceljs/exceljs/blob/v4.4.0/lib/xlsx/xform/sheet/cell-xform.js), [fflate 0.8.2 public streaming ZIP](https://github.com/101arrowz/fflate/blob/v0.8.2/README.md).
