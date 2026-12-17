# Container Form layout

Import ShennongFormGrid and ShennongFormGridItem from @shennong/common-ui/form-layout, and import @shennong/common-ui/form-layout/style.css once in the application adapter.

Grid defaults: minFieldWidth=320px, maxColumns=2, columnGap=16px, rowGap=0px. The local content-box observer computes columns from the container; it does not read viewport breakpoints. Zero/hidden width retains one column; opening/resizing/maximizing triggers normal observation. Invalid dimensions throw. VueUse disconnects on unmount. No global listeners, cache or polling.

`resizeUpdateMode` accepts `sync` (the unchanged default) or `frame`. Opt into `frame` when column reflow changes the observed container's own size: the observer only records its latest width, then commits the column update in the next animation frame of that container's window. Multiple widths share one pending frame; returning to the committed width cancels it. Equal-width notifications do not schedule another update. Column calculations, DOM, styles and field identity are unchanged; this mode does not suppress observer errors.

Frame-mode deactivation cancels pending work and pauses observation; activation observes the current container again, including when its width is unchanged. Unmount, container replacement and mode changes invalidate pending frames, so cancelled callbacks cannot consume a later frame's width. Changing modes restarts observation under the selected behavior. Other consumers remain synchronous unless they explicitly opt in.

Item span accepts a positive integer or full; rowStart starts a new row. Span is clamped to current columns, so narrow forms do not create implicit tracks. Changing columns does not remount fields. Field schemas, label strategy, validators, entries, API and permissions belong to the application. Long text/uploads/entries normally use full; composite fields require semantic review. Entries own any local horizontal scroll.

Optional subpath adds no Ant dependency and does not change root Form defaults. Labels/errors wrap, controls must permit shrinking; errors/save behavior need application browser tests. Algorithm: floor((contentWidth+columnGap)/(minFieldWidth+columnGap)), capped at1..maxColumns. Two default columns need656px; four need1328px. Test thresholds both sides, narrow desktop dialog, max/restore, zoom, low height, values/validation/payload and lifecycle.
