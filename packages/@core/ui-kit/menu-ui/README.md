# 菜单组件

## Popup lifecycle

Closed horizontal and collapsed menus do not keep hidden dismissable layers.
The recursive data wrapper preserves active ancestors even while popup children
are unmounted. Existing NormalMenu props, events and exports stay compatible.

Regression tests cover closed horizontal/vertical menus, initial and retained
active state, expanded selection and nested collapsed selection. Source types
include the tests; published declarations exclude test files.

Ancestor hover-card pointer exits cannot close a menu while its portalled child
owns the pointer. A deepest dismissal clears its parent's pointer flag, so
Escape and later mouse leave can still remove the visible layers.

Closing a popup clears its own child-pointer state and pending timer, including
selection-driven closes where portalled descendants unmount without mouseleave.
Regression coverage includes reopening and leaving after selecting a nested page.

The unique local candidate is 5.7.4-menu-popup.20261009.3; publication and consumer
verification are tracked by the application fix-private-menu-popup-lifecycle
change. Until those gates pass this is not shared adoption. Consumer rollback:
restore dependency/override to 5.7.3 and regenerate only relevant lock records
through the registry, preserving unrelated changes.
