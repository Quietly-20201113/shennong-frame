---
'@shennong/common-ui': patch
---

Add an opt-in flow query toolbar that measures its own container, keeps page actions atomic and right aligned, and accepts a complete business-owned compact action slot for overwide groups. Preserve grouped defaults, retain field identity, expose active action-slot scope, transfer local keyboard focus and clean up width observers.

Add opt-in page-action menu keyboard navigation using the public Dropdown open contract, Escape dismissal, focus restoration and standard trigger/menu associations. Preserve uncontrolled defaults and restore flow context for a focused teleported menu when its action group is replaced.

Wait for real popup/item focus readiness with instance-scoped observers. Focus once per opening and disconnect on success, close or unmount so hidden mounting and late items cannot lose focus or cause stale callbacks to take it again.
