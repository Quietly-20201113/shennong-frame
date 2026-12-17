# Ant Design Vue public capabilities

Import all Ant-specific capabilities from `@shennong/common-ui/antdv`.

Batch A provides business-neutral contracts for table columns and sorting, selectable export, responsive query/action layout, business date presets, operation overflow, and data-heavy dialog content. Consumers inject API calls, DTO mapping, permissions, business actions, file names, and backend parameter conversion.

The package does not persist column preferences implicitly. A consumer may opt in by passing its own storage implementation to `readColumnPreference` and `writeColumnPreference`.

`ShennongColumnSettings` keeps checkbox changes in a draft and updates the consumer only after confirmation. It supports a built-in trigger or a controlled `open` state so a page can place the entry inside its unified action menu.

`ShennongPageActionMenu` groups page-level and selected-record actions in one business-neutral menu. Consumers own permissions, confirmations, loading rules, and action execution.

`ShennongExportWorkflow` receives a `run` function. The runner owns business queries and may report progress; the component owns selection, cancel, explicit retry, and browser download. Closing the workflow aborts the active signal and ignores late results.

Existing `run({ fieldKeys, reportProgress, signal }) => Promise<{ blob, fileName? }>` runners remain valid. The optional `reportStatus` callback is supplied to every runner and accepts partial updates with `stage` (`prepare`, `read`, `write`, `finish`), `percent`, `completedRecords`, `totalRecords`, `completedPages`, `totalPages`, and `generatedRows`. Report completed pages only after their records have been read; generated rows may differ from source records. Counters must be non-negative safe integers. Omitted properties retain their previous value; explicit `undefined` clears that property. Non-finite percentages and invalid counters are ignored. Percentages are explicitly reported values, clamped to 0–100; the workflow does not estimate a percentage or remaining time from stages or counts.

A changed stage clears the previous stage's percentage unless that same update explicitly supplies a percentage. Same-stage counter updates retain an explicitly reported percentage. Completed/total record and page counts are validated as pairs: if the candidate completed count exceeds its known total, the conflicting pair update is ignored and its previous consistent snapshot is retained. This is display validation only; it does not change business data, query limits, or pagination.

The optional `display` object controls `stage`, `percent`, `records`, `pages`, `generatedRows`, `elapsed`, `minimize`, and `confirmLeave`. Only legacy percentage display is enabled by default. New counters require both an explicitly enabled display flag and an actual reported value; unknown totals are omitted. Structured status without a reported percentage hides the percentage. Elapsed time uses a component-local timer only when enabled and running.

When `display.minimize` is enabled, a running workflow can be reduced to a status strip in the component's normal document flow. This keeps the controlled `open` value true and permits continued use of the current page. It does not create a global task, cross-route persistence, background service, or stored task history. Cancellation, an external close, deactivation, and unmount abort the signal and invalidate all late status, failure, and completion callbacks. A runner must cooperate with `signal` to stop its own requests or computation.

When `display.confirmLeave` is explicitly enabled, an internal child registers a leave guard only for its owning Vue Router route, when that route context exists. An active export asks for confirmation before that route is left. A `beforeunload` listener exists only while this option is enabled and the task is running; browsers decide whether and how their native leave prompt appears. Neither guard is installed by default. Forced external close/unmount cannot be prevented by this option. Completion means the result Blob was returned and the browser download was initiated, not that a file was saved to disk.

```ts
const display = { stage: true, records: true, pages: true, generatedRows: true, elapsed: true, minimize: true, confirmLeave: true };
const run: ShennongExportRunner = async ({ fieldKeys, reportStatus, signal }) => {
  reportStatus?.({ stage: 'read', completedPages: 0, completedRecords: 0 });
  // Business adapters own pagination, totals, row mapping and the writer.
  return exportSelectedFields({ fieldKeys, reportStatus, signal });
};
```

The status API does not change query pagination, writer limits, memory use, or file generation. Those capabilities remain separate public contracts and require explicit adapter adoption.

Export workflow actions have component-local readable theme colors for their normal, hover, and keyboard-focus states. Ordinary and retry text derives from Ant's public `theme.useToken().colorText`; primary backgrounds and danger text retain their current semantic color family and are adjusted only when their actual foreground/background contrast is below 4.5. Existing framework color parsing is reused. Focus remains visible, disabled colors/eligibility remain owned by Ant, and no global token or other component style is changed. These calculations do not replace installed light/dark theme and interaction verification.

The main export dialog prefers 520px for up to 12 fields, 760px for 13–24 fields, and 1000px for larger field sets; viewport width always leaves 16px on each side. The actual field-content container determines one to four columns with a 14rem minimum readable width and 0.75rem horizontal gap; field count also limits the number of columns. These are internal layout rules, not new public props. A short status/progress summary and failure/retry feedback remain above the sole scrolling middle section. Fields and explicitly enabled detailed metrics share that middle section; the original footer stays outside it. While fields are disabled for an active export, the middle section can receive keyboard focus for scrolling. No search, select-all action, business pagination or new display default is introduced. Leave confirmation keeps its compact dialog layout.

`ShennongQueryToolbar` keeps its horizontal flex axis and wraps when the container cannot fit its filters and actions. A narrow container does not turn the filter width basis into a fixed empty height. Consumers retain ownership of field widths and operation priority; no application-specific breakpoint override is needed for toolbar height.
