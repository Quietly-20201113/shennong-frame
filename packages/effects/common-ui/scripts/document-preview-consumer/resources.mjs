export function installNativeCounters() {
  const workers = new Set(), urls = new Set(), canvases = new Set();
  const totals = { workersCreated: 0, workersTerminated: 0, urlsCreated: 0, urlsRevoked: 0 };
  const NativeWorker = window.Worker;
  window.Worker = class extends NativeWorker {
    constructor(url, options) { super(url, options); workers.add(this); totals.workersCreated++; }
    terminate() { if (workers.delete(this)) totals.workersTerminated++; return super.terminate(); }
  };
  const createUrl = URL.createObjectURL.bind(URL), revokeUrl = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (value) => { const url = createUrl(value); urls.add(url); totals.urlsCreated++; return url; };
  URL.revokeObjectURL = (url) => { if (urls.delete(url)) totals.urlsRevoked++; return revokeUrl(url); };
  const createElement = document.createElement.bind(document);
  document.createElement = (tag, options) => { const element = createElement(tag, options); if (tag.toLowerCase() === 'canvas') canvases.add(element); return element; };
  window.previewNativeCounts = () => ({ ...totals, workers: workers.size, urls: urls.size, canvases: [...canvases].filter((canvas) => canvas.width || canvas.height).length });
}

// Observe real readers without resolving, retrying, or cleaning up on the UI's behalf.
export function createResourceLedger() {
  const entries = [], frames = [], failures = [];
  const observeDispose = (resource, entry) => {
    const dispose = resource.dispose.bind(resource);
    return () => {
      entry.disposeCalls++;
      let promise;
      try { promise = dispose(); }
      catch (cause) { entry.cleanupFailed = true; failures.push(String(cause)); throw cause; }
      promise.then(() => { entry.disposed = true; }, (cause) => { entry.cleanupFailed = true; failures.push(String(cause)); });
      return promise;
    };
  };
  function wrapReader(reader, format) {
    return (request) => {
      const operation = reader(request), entry = { format, disposeCalls: 0, disposed: false, cleanupFailed: false, state: 'pending', handle: undefined };
      entries.push(entry);
      const result = operation.result.then((handle) => {
        entry.handle = handle; entry.state = 'ready';
        const wrapped = Object.create(handle);
        wrapped.dispose = observeDispose(handle, entry);
        if (format === 'pdf') wrapped.renderPage = async (request) => {
          const frame = await handle.renderPage(request);
          frames.push(frame);
          return frame;
        };
        return wrapped;
      }, (cause) => { entry.state = 'rejected'; throw cause; });
      return { result, dispose: observeDispose(operation, entry) };
    };
  }
  function snapshot() {
    return {
      native: window.previewNativeCounts(), failures: [...failures], framesLive: frames.filter((frame) => frame.rgba.length).length,
      entries: entries.map(({ format, state, disposed, cleanupFailed, disposeCalls, handle }) => ({
        format, state, disposed, cleanupFailed, disposeCalls,
        payload: !handle ? 0 : format === 'docx' ? handle.html.length + handle.css.length : format === 'xlsx' ? handle.sheets.length : 0,
      })),
      hosts: document.querySelectorAll('.sn-document-preview iframe, .sn-document-preview canvas, .sn-document-preview tbody').length,
    };
  }
  return { wrapReader, snapshot };
}
