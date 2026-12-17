# QR PNG export

`@shennong/common-ui/antdv` exposes `renderQrCodePng(value, options): Promise<Uint8Array>` and `QrCodePngOptions`. It loads common-ui's existing declared qrcode dependency lazily through its package root. No extra dependency, application API, download, DOM attachment or persistent state is added.

```ts
import { renderQrCodePng } from '@shennong/common-ui/antdv';

const png = await renderQrCodePng('A1', {
  errorLevel: 'L',
  signal: controller.signal,
  size: 150,
});
```

The input is a non-empty string and is encoded exactly, including spaces. The image is black on opaque white with no extra quiet-zone margin. The new helper defaults to error level M and preferred size160; supported error levels are L/M/Q/H. Size must be a positive integer at most4096. The encoder can increase a requested width that is too small for its QR modules; callers own final label layout and display size. This helper does not change authentication QR components or their existing defaults.

`allowEmpty: true` explicitly permits an empty string and encodes one empty Byte segment through the encoder's public Uint8Array segment API. It defaults to false, accepts only a boolean and does not coerce values or trim spaces. Applications own any conversion of legacy numeric inputs and their chosen error level; the helper's default error level remains M. The opt-in is snapshotted with the other options before asynchronous work.

Cancellation is checked before encoding and after its asynchronous completion. A cancelled result rejects with AbortError and returns no PNG. The underlying encoder has no interruption contract, so in-progress CPU work can finish; its stale result is discarded. Encoding/capacity/decoding errors propagate and do not become successful blank images. Calls use independent inputs and return fresh byte arrays.

The browser encoder uses a detached canvas internally without inserting it into the page. Browser canvas support is required for that implementation; Node and DOM test environments do not prove a browser-generated image or QR decoding. Package/public-declaration checks, browser decoding and representative installed-consumer validation remain separate release evidence. Business text, dates, labels and XLSX embedding remain outside common-ui.
