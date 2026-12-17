# Optional map sessions

Import createMapLocationSession from @shennong/plugins/maps. The HTML frame is shipped beside this isolated ES2015 entrypoint; bundlers must retain its new-URL asset reference.

Pass an HTTPS AMap SDK URL with Geocoder enabled and an approved proxy configuration (or a JS security code, never both). Configuration is supplied by the application, never persisted or logged by the package.

Each call owns an opaque-origin sandboxed iframe and one MessageChannel. No application-window SDK globals, window message listener, polling, shared cache or retry is installed. The iframe sandbox always remains allow-scripts; service compatibility must be tested without weakening that boundary.

searchAddress preserves null positions in batch responses. reverseAddress is explicit, not automatically called on every point event. moveTo changes the view without selecting a point. Abort signals reject waiting operations; destroy rejects all pending work and removes the frame. Service errors carry bounded codes, without credential-bearing provider text.

The application owns address reconciliation, batch pacing/retries, DTOs, lifecycle, permissions and user confirmation. Tests with an SDK fixture prove session mechanics only, not real credentials, provider availability, proxy CORS or physical devices. Existing package exports and artifact bytes remain the rollback baseline.
