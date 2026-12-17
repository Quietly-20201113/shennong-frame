# DOCX / XLSX optional preview

This release exposes only `@shennong/plugins/document-preview/docx` and
`@shennong/plugins/document-preview/xlsx`. PDF and its Vite asset adapter remain
unpublished candidates; PDF attachments must keep their existing original download.
No document engine is aggregated into the existing root or Office entry.

```ts
import { readDocxPreview } from '@shennong/plugins/document-preview/docx';
import { createXlsxPreviewOperation } from '@shennong/plugins/document-preview/xlsx';

const controller = new AbortController();
const operation = readDocxPreview({ bytes, signal: controller.signal });
try {
  const handle = await operation.result;
  // Pass this neutral handle to the isolated common-ui preview, not arbitrary innerHTML.
  // Keep the operation alive while reading. Release it on close/replacement/unmount.
} catch (error) {
  await operation.dispose();
  throw error;
}
// On close: controller.abort(); await operation.dispose();
```

Both readers return `{ result, dispose }`; their neutral handles also expose the
same asynchronous idempotent `dispose`. Cancellation invalidates old results but
does not promise instantaneous CPU termination. Await cleanup; late resources and
cleanup failures remain tracked. Each operation synchronously snapshots its input.
Inputs are binary `ArrayBuffer` snapshots plus a required `AbortSignal`, never an
attachment URL, token, business DTO or engine object. Limits may only be tightened.
The caller owns download, file identity, permission, business errors and the parent
modal's sole fullscreen state.

DOCX returns `format`, checked `html`, checked `css`, `scopeClass` and `dispose`.
The final display must use the reviewed sandbox/CSP component. ZIP, XML, images,
DOM and CSS budgets apply; external relationships and dangerous CSS reject the
whole operation. Normal text, tables, PNG/JPEG survive. Unsupported layout and
ordinary numbering styles are removed; Office layout equality is not promised.
The renderer uses base64 images and ignores embedded fonts; it must not create
object URLs or fetch document resources.

XLSX returns `format`, ordered `sheets: { name, rows: string[][] }[]` and `dispose`.
It uses the unchanged Office reader once, then produces text values with internal
holes, cached formula results, finite numbers, booleans and UTC dates. It neither
recalculates formulas nor creates hyperlink navigation. Styles, merged layout,
numeric display formatting, charts and images are not retained. Consumers must
show: “仅显示单元格内容，不保留原表格格式；完整样式请下载查看。”
Limit mounted cells to the approved UI budget; never render the entire workbook.
Disposed handles clear their retained content and must not be reused.

The controlled gate is `pnpm --filter @shennong/plugins run verify:document-preview
<absolute-installed-plugins-baseline>`, from the real framework root. It checks
full types, fail-stop counterexamples, DOCX/XLSX/Office tests, old aggregate build,
isolated build, actual pack, public declarations/old SHA and same-tar dual-base
es2015 browser reading. An independent audit and representative consumer are still
required; this command never publishes or installs a package.

Baseline is plugins `5.7.3-office-xlsx.20261009.2`. Old root JS/CSS/declarations and
Office JS/declarations stay byte-identical. The actual workspace already consumes
utils `5.8.2-decimal.20261009.1`, so packing resolves that dependency instead of the
baseline tar's `5.8.1-csv`; this metadata change is explicit, not an old-identity
claim. Runtime additions are docx-preview `0.4.0`, DOMPurify `3.4.16`, css-tree
`3.2.1`. PDF.js `6.4.299` is retained only as a development dependency for deferred
source typechecking, not a published runtime dependency or shipped implementation.
Rollback uses the recorded previous exact plugins tar/version and corresponding
application dependency/lock state; it does not alter other dirty work.
