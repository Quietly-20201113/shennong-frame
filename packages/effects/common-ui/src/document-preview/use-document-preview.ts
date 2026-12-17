import type { ShennongDocumentPreviewDisposable, ShennongDocumentPreviewLimits, ShennongDocumentPreviewPdfPage, ShennongDocumentPreviewProps, ShennongDocumentPreviewReadOperation, ShennongDocumentPreviewResult, ShennongDocumentPreviewState } from './types';

import { onDeactivated, onUnmounted, ref, shallowRef, watch } from 'vue';

import { buildDocumentPreviewSrcdoc, resolvePreviewLimits, validatePreviewPage, validatePreviewWorkbook } from './preview-contract';

interface PreviewSession {
  revision: number;
  controller: AbortController;
  renderController?: AbortController;
  renderRevision: number;
  limits: Readonly<ShennongDocumentPreviewLimits>;
  bytes?: ArrayBuffer;
  operation?: ShennongDocumentPreviewReadOperation<ShennongDocumentPreviewResult>;
  result?: ShennongDocumentPreviewResult;
  page?: ShennongDocumentPreviewPdfPage;
}

export function useDocumentPreview(props: ShennongDocumentPreviewProps, reportError: (cause: unknown) => void, reportReady: () => void) {
  const status = ref<ShennongDocumentPreviewState>('idle');
  const result = shallowRef<ShennongDocumentPreviewResult>();
  const page = shallowRef<ShennongDocumentPreviewPdfPage>();
  const pageNumber = ref(1);
  const isRendering = ref(false);
  let session: PreviewSession | undefined;
  let isDeactivated = false;
  let isUnmounted = false;
  let openRevision = 0;
  let width = 640;
  let scale = 1;
  const disposals = new WeakMap<ShennongDocumentPreviewDisposable, Promise<void>>();
  const pendingDisposals = new Set<Promise<void>>();
  const cleanupFailures = shallowRef<readonly { revision: number; cause: unknown }[]>([]);

  function recordCleanupFailure(revision: number, cause: unknown) {
    if (!cleanupFailures.value.some((failure) => failure.revision === revision && failure.cause === cause)) {
      cleanupFailures.value = [...cleanupFailures.value, { revision, cause }];
    }
  }

  function release(owned: PreviewSession, resource?: ShennongDocumentPreviewDisposable) {
    if (!resource) return Promise.resolve();
    const existing = disposals.get(resource);
    if (existing) return existing;
    let disposal: Promise<void>;
    try { disposal = Promise.resolve(resource.dispose()); }
    catch (cause) { disposal = Promise.reject(cause); }
    disposals.set(resource, disposal);
    pendingDisposals.add(disposal);
    // Observe the rejection without converting the owned cleanup barrier into success.
    void disposal.then(() => pendingDisposals.delete(disposal), (cause) => recordCleanupFailure(owned.revision, cause));
    return disposal;
  }

  function releaseSession(owned: PreviewSession) {
    owned.controller.abort();
    owned.renderController?.abort();
    owned.renderRevision += 1;
    release(owned, owned.page);
    release(owned, owned.result);
    release(owned, owned.operation);
    owned.page = undefined;
    owned.result = undefined;
    owned.bytes = undefined;
    owned.operation = undefined;
  }

  function isCurrent(owned: PreviewSession) {
    return session === owned && !owned.controller.signal.aborted && !isUnmounted && !isDeactivated && props.active;
  }

  function fail(owned: PreviewSession, cause: unknown) {
    if (!isCurrent(owned)) return;
    session = undefined;
    result.value = undefined;
    page.value = undefined;
    isRendering.value = false;
    status.value = 'error';
    releaseSession(owned);
    reportError(cause);
  }

  async function dispose(invalidateOpen = true) {
    if (invalidateOpen) openRevision += 1;
    const owned = session;
    session = undefined;
    result.value = undefined;
    page.value = undefined;
    isRendering.value = false;
    status.value = 'idle';
    if (owned) releaseSession(owned);
    await Promise.all([...pendingDisposals]);
  }

  async function renderPage(number = pageNumber.value) {
    const owned = session;
    const document = owned?.result;
    if (!owned || document?.format !== 'pdf' || !isCurrent(owned)) return;
    if (!Number.isSafeInteger(number) || number < 1 || number > document.pageCount) return;
    owned.renderController?.abort();
    owned.renderController = new AbortController();
    const revision = ++owned.renderRevision;
    const previous = owned.page;
    owned.page = undefined;
    page.value = undefined;
    pageNumber.value = number;
    isRendering.value = true;
    try {
      await release(owned, previous);
      if (!isCurrent(owned) || owned.renderRevision !== revision) return;
      const rendered = await document.renderPage({ pageNumber: number, widthPx: Math.max(1, Math.floor(width * scale * (window.devicePixelRatio || 1))), signal: owned.renderController.signal });
      if (!isCurrent(owned) || owned.renderRevision !== revision) { await release(owned, rendered); return; }
      owned.page = rendered;
      validatePreviewPage(rendered, owned.limits);
      page.value = rendered;
      status.value = 'ready';
    } catch (cause) {
      if (owned.renderRevision === revision) fail(owned, cause);
    } finally {
      if (isCurrent(owned) && owned.renderRevision === revision) isRendering.value = false;
    }
  }

  async function open() {
    const requestRevision = ++openRevision;
    try { await dispose(false); }
    catch (cause) {
      if (requestRevision === openRevision && props.active && !isDeactivated && !isUnmounted) {
        status.value = 'error';
        reportError(cause);
      }
      return;
    }
    if (requestRevision !== openRevision || !props.active || isDeactivated || isUnmounted) return;
    const loader = props.loaders[props.format];
    let limits: Readonly<ShennongDocumentPreviewLimits>;
    try {
      limits = resolvePreviewLimits(props.limits);
      if (!loader) throw new Error('文件类型暂不支持查看');
    } catch (cause) { status.value = 'error'; reportError(cause); return; }
    const owned: PreviewSession = { revision: requestRevision, controller: new AbortController(), renderRevision: 0, limits };
    session = owned;
    status.value = 'loading';
    pageNumber.value = 1;
    scale = 1;
    const format = props.format;
    const read = props.read;
    try {
      const bytes = await read(owned.controller.signal);
      if (!isCurrent(owned)) return;
      if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > limits.maxBytes) throw new Error('文件为空或超出可查看范围');
      owned.bytes = new Uint8Array(bytes).buffer;
      const shared = { maxInputBytes: limits.maxBytes };
      const readerLimits = format === 'pdf' ? { ...shared, maxPages: limits.maxPages, maxCanvasPixels: limits.maxCanvasPixels }
        : format === 'docx' ? { ...shared, maxPages: limits.maxPages }
          : { ...shared, maxCellCodePoints: limits.maxCellCharacters, maxTotalCodePoints: limits.maxWorkbookCharacters };
      owned.operation = loader({ bytes: owned.bytes, signal: owned.controller.signal, limits: readerLimits });
      const loaded = await owned.operation.result;
      if (!isCurrent(owned)) { await release(owned, loaded); return; }
      owned.bytes = undefined;
      owned.result = loaded;
      if (loaded.format !== format) throw new Error('文件内容与类型不一致');
      if (loaded.format === 'xlsx') {
        validatePreviewWorkbook(loaded.sheets, limits);
        if (!loaded.sheets.some((sheet) => sheet.rows.length)) {
          await dispose(false);
          if (requestRevision === openRevision && props.active && !isDeactivated && !isUnmounted) status.value = 'empty';
          return;
        }
      } else if (loaded.format === 'pdf' && (!Number.isSafeInteger(loaded.pageCount) || loaded.pageCount <= 0 || loaded.pageCount > limits.maxPages)) {
        throw new Error('文件页数超出可查看范围');
      }
      if (loaded.format === 'docx') buildDocumentPreviewSrcdoc(loaded.html, loaded.css, loaded.scopeClass);
      result.value = loaded;
      if (loaded.format === 'pdf') await renderPage(1);
      else { status.value = 'ready'; reportReady(); }
    } catch (cause) {
      if (isCurrent(owned)) fail(owned, cause);
      else if (requestRevision === openRevision && !session && props.active && !isDeactivated && !isUnmounted) {
        status.value = 'error';
        reportError(cause);
      }
    }
  }

  function fit(nextWidth: number) {
    if (!Number.isFinite(nextWidth) || nextWidth <= 0) return;
    const rounded = Math.floor(nextWidth);
    if (rounded === width) return;
    width = rounded;
    void renderPage();
  }

  function zoom(nextScale: number) {
    if (![0.5, 1, 1.5, 2].includes(nextScale)) return;
    scale = nextScale;
    void renderPage();
  }

  watch(() => [props.active, props.sourceKey, props.format, props.read, props.loaders, props.limits], () => { void open(); }, { immediate: true });
  function cleanupLifecycle() {
    const revision = session?.revision ?? openRevision;
    void dispose().catch((cause) => {
      if (!cleanupFailures.value.some((failure) => failure.cause === cause)) recordCleanupFailure(revision, cause);
    });
  }
  onDeactivated(() => { isDeactivated = true; cleanupLifecycle(); });
  onUnmounted(() => { isUnmounted = true; cleanupLifecycle(); });
  return { status, result, page, pageNumber, isRendering, cleanupFailures, open, dispose: () => dispose(), renderPage, fit, zoom, failDisplay: (cause: unknown) => { if (session) fail(session, cause); }, activate: () => { if (isDeactivated) { isDeactivated = false; void open(); } } };
}
