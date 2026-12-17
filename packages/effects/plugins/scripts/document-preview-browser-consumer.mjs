export const previewBrowserConsumer = `
import { readDocxPreview } from '@shennong/plugins/document-preview/docx';
import { createXlsxPreviewOperation } from '@shennong/plugins/document-preview/xlsx';
const request = (bytes, signal, limits) => ({ bytes: Uint8Array.from(bytes).buffer, signal, limits });
const readers = { docx: readDocxPreview, xlsx: createXlsxPreviewOperation };
const counters = { urls: 0, urlCreations: 0, bitmaps: 0, bitmapCreations: 0, bitmapCloses: 0, workers: 0, canvases: new Set(), hosts: new Set() };
let pendingHosts = 0;
const createElement = document.createElement.bind(document);
document.createElement = function(tag, options) {
  const element = createElement(tag, options);
  if (tag.toLowerCase() === 'canvas') counters.canvases.add(element);
  if (tag.toLowerCase() === 'div' && pendingHosts) { counters.hosts.add(element); pendingHosts--; }
  return element;
};
const createUrl = URL.createObjectURL.bind(URL), revokeUrl = URL.revokeObjectURL.bind(URL);
const urls = new Set();
URL.createObjectURL = (value) => { const url = createUrl(value); counters.urls++; counters.urlCreations++; urls.add(url); return url; };
URL.revokeObjectURL = (url) => { if (urls.delete(url)) counters.urls--; revokeUrl(url); };
const decode = createImageBitmap;
let pendingDecode;
globalThis.createImageBitmap = async (...args) => {
  const bitmap = await decode(...args); counters.bitmaps++; counters.bitmapCreations++;
  const close = bitmap.close.bind(bitmap); let closed = false;
  bitmap.close = () => { if (!closed) { closed = true; counters.bitmaps--; counters.bitmapCloses++; } close(); };
  if (pendingDecode) await pendingDecode(bitmap);
  return bitmap;
};
const resources = () => ({ urls: counters.urls, bitmaps: counters.bitmaps,
  canvases: [...counters.canvases].filter((canvas) => canvas.width || canvas.height).length,
  hosts: [...counters.hosts].filter((host) => host.childNodes.length || host.isConnected).length,
  workers: counters.workers });
const startRead = (format, input) => {
  // Capture the operation's body/style roots, not removed descendants kept alive only by this probe.
  if (format === 'docx') pendingHosts = 2;
  return readers[format](input);
};
window.previewGate = {
  resources,
  totals: () => ({ urlCreations: counters.urlCreations, bitmapCreations: counters.bitmapCreations, bitmapCloses: counters.bitmapCloses }),
  hostDetails: () => [...counters.hosts].filter((host) => host.childNodes.length || host.isConnected).map((host) => ({ connected: host.isConnected, html: host.outerHTML.slice(0, 250), parent: host.parentElement?.tagName })),
  async read(format, bytes) {
    const operation = startRead(format, request(bytes, new AbortController().signal));
    let output;
    try {
      const handle = await operation.result;
      if (format === 'docx') {
        output = document.createElement('div'); output.innerHTML = handle.html;
        const dimensions = await Promise.all([...output.querySelectorAll('img')].map(async (image) => { await image.decode(); return [image.naturalWidth, image.naturalHeight]; }));
        const result = { body: handle.html.includes('same-tar-numbered-body-0') && handle.html.includes('中文正文'), table: handle.html.includes('same-tar-table-0') && handle.html.includes('中文表格') && !!output.querySelector('table'), dimensions, css: handle.css.length, capturedHosts: counters.hosts.size, unsafe: !!output.querySelector('script,iframe,form,a[href],style') };
        await operation.dispose(); await operation.dispose(); output.replaceChildren(); output.remove();
        return { ...result, released: handle.html.length + handle.css.length, resources: resources() };
      }
      const sheets = handle.sheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows.map((row) => [...row]) }));
      await operation.dispose(); await operation.dispose();
      return { sheets, released: handle.sheets.length, resources: resources() };
    } finally { pendingHosts = 0; output?.replaceChildren(); output?.remove(); await operation.dispose(); }
  },
  async reject(format, bytes, limits, aborted = false) {
    const controller = new AbortController(); if (aborted) controller.abort();
    let operation; let failure;
    try { operation = startRead(format, request(bytes, controller.signal, limits)); await operation.result; }
    catch (error) { failure = { name: error.name, message: error.message }; }
    finally { pendingHosts = 0; if (operation) { await operation.dispose(); await operation.dispose(); } }
    return { failure, resources: resources() };
  },
  async replace(bytes) {
    let release, announce;
    const pending = new Promise((resolve) => { release = resolve; });
    const started = new Promise((resolve) => { announce = resolve; });
    let hold = true;
    pendingDecode = async () => { if (hold) { announce(); await pending; } };
    const first = startRead('docx', request(bytes, new AbortController().signal));
    const old = first.result.then(() => 'UNEXPECTED_SUCCESS', (error) => error.name);
    try {
      await Promise.race([started, old.then((value) => { throw new Error('Decoder did not start: ' + value); })]);
      const disposal = first.dispose(); hold = false;
      const second = startRead('docx', request(bytes, new AbortController().signal));
      try {
        const handle = await second.result, html = handle.html;
        release(); await disposal;
        const failure = await old;
        const unchanged = handle.html === html && html.includes('same-tar-numbered-body-0');
        await second.dispose(); await first.dispose();
        return { failure, unchanged, released: handle.html.length, resources: resources() };
      } finally { release(); await second.dispose(); }
    } finally { release(); pendingHosts = 0; pendingDecode = undefined; await first.dispose(); }
  }
};
`;
