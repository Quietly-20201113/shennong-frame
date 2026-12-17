---
'@shennong/common-ui': patch
---

Add an optional FormGrid `resizeUpdateMode="frame"` for containers whose column reflow changes their measured height. The default synchronous mode, column calculations, field identity and styles remain unchanged. Frame mode coalesces width updates and invalidates pending work on deactivation, unmount, container replacement or mode changes.

This unique prerelease is for local registry validation of the purchase-order form only. Shared publication and broader adoption are not authorized.
