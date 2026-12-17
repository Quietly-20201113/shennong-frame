# Word documents

Import only the public optional entrypoint:

```ts
const { generateWordDocument } = await import('@shennong/plugins/office');
const output = await generateWordDocument(document, { signal });
```

`parseWordImage({ bytes, format }, { signal })` returns `WordImageDimensions` (`widthPx`, `heightPx`, `format`) from the real decoded pixels. Its `WordImageInput` accepts only Uint8Array PNG/JPEG bytes, not URLs or display dimensions. It snapshots input and reuses the same validation/decoder as generation; cancellation closes the bitmap and rejects output. Applications keep fetching, size limits, aspect-ratio decisions and signature configuration outside this contract.

The public `WordDocument`, `WordBlock`, `WordParagraph`, `WordInline`, and `WordGenerationOptions` types contain no third-party or business DTOs. The result is a genuine DOCX Blob with MIME `application/vnd.openxmlformats-officedocument.wordprocessingml.document`.

The same optional entry also exposes the independent `generateImageXlsxWorkbook`
and public `ImageXlsxWorkbook`, `ImageXlsxSheet`, `ImageXlsxImage`,
`ImageXlsxWriteOptions` and `ImageXlsxWriteLimits` contracts. See [XLSX.md](XLSX.md)
for embedded PNG/JPEG, zero-based anchors, row heights, input/pixel/ZIP budgets and
cancellation. This API returns a Blob without downloading and does not change
Word generation, the original value-only XLSX writer, or their public defaults.

- A4 portrait/landscape pages have explicit millimeter margins. Each logical page starts a section on a new page; long content may naturally continue to another physical page. Word/WPS layout remains a separate acceptance layer.
- Plain text preserves spaces, zero, CRLF/LF/CR and empty lines. HTML is text, never interpreted. XML-illegal text is rejected rather than silently dropped.
- Tables require positive column percentages totaling 100 and complete rows. Spans must be positive integers. Borders default to visible; false removes them.
- PNG/JPEG bytes are embedded unchanged after file validation and real raster decoding. PNG chunk CRCs and terminal structure are checked; JPEG must have complete start/end markers and be decodable. Display dimensions must be finite and positive; callers own aspect ratio and image size budgets.
- Images require the standard browser `createImageBitmap` API. Environments without a raster decoder reject image generation explicitly; no URL, network, document element, download, or persistent cache is created by this package.
- Inputs are snapshotted before asynchronous work. Decoded bitmaps are closed. Cancellation before, during image decoding, or after packaging rejects with `AbortError`. docx has no compression cancellation API; CPU work may finish but its stale Blob is not returned. Packing and decoding failures propagate.

`docx` is pinned to 9.8.1 and dynamically imported by the generator. Office is not re-exported from the root. Vite builds the existing aggregate/CSS first, preserving installed 5.7.1's explicit CSS-loading behavior; tsdown then builds only `dist/office`. The public declaration has no docx imports. Do not load the generator during ordinary application initialization.

## Verification

From the framework root, `pnpm --filter @shennong/plugins run verify:office <installed-5.7.1-directory>` runs eight controlled stages: full package typechecking, fail-stop counterexamples, real OOXML/image tests, the legacy build, the isolated Office build, actual packing into a fresh run directory, artifact/public declaration checks, and real same-tar Chromium generation. It never publishes. A nonzero exit, signal, spawn error or declaration diagnostic stops the batch; a publication continuation can only follow the entire successful chain and independent review.

The compatibility baseline is the actual installed rollback manifest's published `exports`, with its name and exact 5.7.1 version checked, not Git HEAD. Artifact validation writes a fresh receipt containing the tar SHA256, exact extraction directory and every packed file hash. The browser stage takes that receipt plus the same tar path, verifies tar and extracted bytes before and after generation, and reports the same SHA256. Arbitrary old directories and mutated tar/outputs are rejected. The parent rechecks identity before reporting success. Generated verification directories remain under framework `node_modules`; installed engine dependencies are linked for this smoke, not claimed as registry installation. Chromium uses an isolated blank page, no Docker account or HTTP requests.

The framework's Node 20 declaration remains unchanged, but docx 9.8.1's resolved nanoid 6 declares Node `^22 || ^24 || >=26`. This candidate is verified on Node 24.11.1, not Node 20. The ERP application's Node 24 path is supported; no broader engine compatibility is claimed.

Local candidate: `5.7.2-office-word.20261009.1`. Installation and representative consumer acceptance are separate gates; local validation is not shared adoption. Rollback consumers to exact `@shennong/plugins` 5.7.1 and its registry lock entry, removing only the Office adapter without reverting unrelated changes.

Official API references: [docx 9.8.1](https://github.com/dolanmiu/docx/releases/tag/9.8.1), [Packer](https://docx.js.org/api/classes/index.Packer.html), [table options](https://docx.js.org/api/types/index.ITableOptions.html).
