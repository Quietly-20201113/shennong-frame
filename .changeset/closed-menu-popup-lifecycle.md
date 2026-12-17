---
'@shennong-core/menu-ui': patch
---

Close hidden menu popup layers instead of leaving them registered above business
dialogs. Preserve active ancestors and nested selection while popup descendants
are unmounted; clear submenu timers on unmount. Public menu contracts stay compatible.

Keep ancestor pointer state when HoverCard emits a close after entering a
portalled child; clear it when the deepest layer dismisses. The first local
candidate failed the real horizontal nested-pointer test; release a new unique
candidate instead of overwriting it.

The second candidate exposed a select/reopen/leave regression in the independent
browser audit. Clear each closing popup's own child-pointer state and timer;
retain the failed candidates and validate a unique third candidate.
