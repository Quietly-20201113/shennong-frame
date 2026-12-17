---
'@shennong/common-ui': patch
'@shennong/hooks': patch
'@shennong/plugins': patch
---

Add optional structured export status and display controls while retaining existing
runner, selection, cancellation and download contracts. Minimize and leave
protection are opt-in and scoped to the owning workflow.

Expose validated, backpressured page consumption and an async page iterator without
collecting business records. Add incremental XLSX generation from sync/async row
sources with the existing serialization safety and resource budgets. Existing
collectors and workbook entrypoints remain compatible; consumers explicitly choose
the new capabilities. Final Blob bytes and identity keys still consume memory.

This prerelease is for local-registry validation only; it does not enroll business
pages, raise limits, or assert physical-device/production adoption.

Keep export action text readable in light/dark themes and interactive states with
workflow-local semantic colors. Global theme tokens and other components remain
unchanged; this supplement is explicitly approved for the public export workflow.

Pin the existing short export feedback above a single scrolling field/detail
area. Adapt the public field selector to its available width and field count,
capping columns at four without changing business fields, switches or runners.
