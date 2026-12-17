---
'@shennong/common-ui': patch
---

Use Ant Design Vue Checkbox in ExportWorkflow so field selection inherits the current theme. Reduce desktop field rows to 36px with an 8px grid gap, retain 44px targets on narrow or coarse-pointer devices, and allow long labels to wrap.

The public props, events, field order, default and disabled selections, cancellation, progress, download and retry contracts are unchanged. This unique local prerelease is for consumer validation; rollback uses 5.8.11-query-flow.20261126.3.
