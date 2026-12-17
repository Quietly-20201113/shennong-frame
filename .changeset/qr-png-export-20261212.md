---
'@shennong/common-ui': patch
---

Expose the optional renderQrCodePng helper from the antdv entry using the existing qrcode dependency. The helper preserves input text, validates image options, returns PNG bytes and rejects cancelled output. Empty Byte content is available only through an explicit allowEmpty opt-in; default empty rejection and existing QR component defaults remain unchanged.
