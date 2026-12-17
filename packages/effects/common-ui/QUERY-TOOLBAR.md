# Query toolbar layout

`ShennongQueryToolbar` keeps `layout="grouped"` as its default. Existing filter,
primary-action and secondary-action slots keep their grouped layout. Opt into
`layout="flow"` to let filter items use complete lines and place one indivisible
action group at the last line's right edge. When the remaining line space is too
small, the whole group moves to a new line and remains right aligned.

Flow mode uses `display: contents` for the filter slot wrapper. Consumers must
expose their filter items to that flow rather than retaining a fixed-column or
full-width inner form. Field sizing and business query semantics stay with the
consumer.

## Compact actions

Supply `compact-actions` as the **complete** compact group, including core query
controls and one business-owned overflow entry. The toolbar compares the full
group's intrinsic width with the actual toolbar content width using
`ResizeObserver`. It switches only when the full group is wider than the entire
container. An exact fit uses the full group. Remaining space on the last line
does not select compact mode.

The package never infers priorities from VNodes or moves business operations into
menus. The consumer retains action order, events, permissions, loading and
disabled states, and must ensure its compact group fits its minimum supported
container. Without a compact slot, an overwide full group stays indivisible;
that consumer has not satisfied the narrow-container contract. Unsupported
`ResizeObserver` environments retain the full group and need separate support
validation.

All action slots receive a typed `{ active: boolean }` scope. Grouped slots are
always active. In flow mode, the full slots stay mounted but become inactive,
hidden and inert during compact mode; their intrinsic size stays measurable.
The compact slot is mounted only while active. Filters and full action elements
retain their DOM identity across width changes.

For teleported menus, use `active` to close or remount the menu when its group
becomes inactive. Do not remove the full action buttons: changing their measured
width can create compact/full oscillation. Hidden/inert ancestors cannot close a
menu teleported outside that group. When focus is in the group being replaced,
the toolbar moves it to the first enabled focusable control in the newly active
group; it does not move focus from the filters or elsewhere.

`ShennongPageActionMenu` provides opt-in `keyboardNavigation` (default `false`).
It controls the public Dropdown `open`/`openChange` contract: native Enter/Space
or ArrowDown opens the menu and focuses its first enabled item; ArrowUp/Down and
Home/End move among enabled items. Escape from its trigger or overlay closes the
menu and restores its own trigger. Outside clicks and action execution close
without taking focus from a newly opened business dialog. The trigger exposes
`aria-haspopup`, `aria-expanded` and `aria-controls`, and its unique ID labels the
menu. The flow toolbar uses this standard label association to retain keyboard
context when the focused menu is teleported outside a group that becomes
inactive. Unrelated menus do not trigger a focus transfer. Default consumers
retain the uncontrolled Dropdown and original overlay structure.

`ShennongPageActionMenu` also provides optional `readable` (default `false`).
When enabled, group titles use the current Ant theme's `colorText` token and
Dropdown menu items have a minimum height of `2.75rem` (44px at the standard
16px root size). This opt-in is independent of `keyboardNavigation`; it keeps
groups, action order, disabled/loading/danger state and `execute` unchanged.
Omitted or false values preserve the existing presentation. Enable it only
for explicitly adopted consumers; it does not alter global Ant tokens.

```vue
<ShennongPageActionMenu :groups="pageGroups" keyboard-navigation readable />
```

Each `ShennongPageActionGroup` can opt in to `headerTone: 'muted'`. Only that
group's full-width title uses the current Ant `colorFillSecondary` background
and `colorText` text. Omitted values preserve the original group title and
action presentation. The tone is independent of `readable` and
`keyboardNavigation`; action states, ordering and execution are unchanged.
Removing the tone restores the current theme's original presentation.

```ts
const groups: ShennongPageActionGroup[] = [
  { key: 'page', label: '页面操作', actions: pageActions },
  { key: 'context', label: '当前数据', headerTone: 'muted', actions: contextActions },
];
```

Component and compiled-style checks establish the optional contract. The
installed consumer must still verify enabled themes at 4.5:1, actual touch
targets, long menus, narrow/low-height viewports and keyboard focus. A local
candidate does not establish shared publication or physical-device support.

Initial menu focus waits for an enabled item's nonzero layout rectangle and
visible, non-inert state. Mounted content may still be hidden by the Dropdown
popup, or its items may arrive later. While that opening is pending, this
instance observes its overlay size and subtree plus style/visibility attributes
on its current ancestor chain. It focuses once, then disconnects. Close,
unmount and a replacement opening invalidate pending callbacks and dispose the
observers; later item changes do not take focus again. It uses no fixed delay,
polling or document-wide subtree observer.

```vue
<ShennongQueryToolbar layout="flow">
  <template #filters><!-- direct filter items --></template>
  <template #primary-actions><!-- full query controls --></template>
  <template #secondary-actions="{ active }">
    <PageActionMenu :key="String(active)" :groups="pageGroups" keyboard-navigation />
  </template>
  <template #compact-actions>
    <!-- core query controls + one overflow entry, declared by the consumer -->
  </template>
</ShennongQueryToolbar>
```

## Verification and adoption

Pure width tests and mounted component tests cover thresholds, dynamic action
width, field identity, inactive groups, scoped activity, focus transfer and
observer cleanup, opt-in menu keys, hidden/late-item readiness, stale observer
callbacks and teleported focus ownership. They do not
prove browser geometry. The installed consumer
must verify same-line/exact/wrapped group placement, wide and nested narrow
containers, 360/390/768 widths, zoom and long labels, menu-open resizing,
keyboard/touch operation and enabled themes. Observe stable full-group widths
through compact/full transitions to exclude resize loops.

Publish a unique candidate and install from the authorized registry before
claiming consumer availability. Package source alone is not adoption evidence.
Rollback restores the prior package version and removes the opt-in `layout`
and compact slot usage; unrelated grouped consumers need no changes.
