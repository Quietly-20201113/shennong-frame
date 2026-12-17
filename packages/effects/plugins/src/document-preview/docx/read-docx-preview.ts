import type { DocxPreviewHandle, DocxPreviewLimits, PreviewReadOperation, PreviewRequest } from '../types';
import { snapshotPreviewBytes } from '../budget';
import { createPreviewOperation } from '../operation';
import { resolveDocxLimits } from './docx-limits';
import { inspectDocxArchive } from './docx-preflight';
import { sanitizeDocxHosts } from './docx-html';

export function readDocxPreview(request: PreviewRequest<DocxPreviewLimits>): PreviewReadOperation<DocxPreviewHandle> {
  const limits = resolveDocxLimits(request.limits);
  // Snapshot synchronously before the operation's first await so callers cannot mutate the document.
  let snapshot: ArrayBuffer | undefined = snapshotPreviewBytes(request.bytes, limits.maxInputBytes);
  return createPreviewOperation(request.signal, async (context) => {
    context.own(() => { snapshot = undefined; });
    context.assertActive();
    const approvedImages = await inspectDocxArchive(snapshot!, limits, context.signal);
    context.own(() => approvedImages.clear());
    context.assertActive();
    const body = document.createElement('div');
    const styles = document.createElement('div');
    const releaseHosts = context.own(() => {
      for (const host of [body, styles]) {
        for (const image of host.querySelectorAll('img')) image.removeAttribute('src');
        host.replaceChildren();
        host.remove();
      }
    });
    const { renderAsync } = await import('docx-preview');
    context.assertActive();
    try {
      await renderAsync(snapshot!, body, styles, {
        className: 'docx', inWrapper: true, hideWrapperOnPrint: false,
        useBase64URL: true, ignoreFonts: true, renderAltChunks: false,
        experimental: false, renderChanges: false, renderComments: false,
        renderHeaders: true, renderFooters: true, renderFootnotes: true,
        renderEndnotes: true, breakPages: true, ignoreLastRenderedPageBreak: true,
        ignoreWidth: false, ignoreHeight: false, debug: false,
      });
      context.assertActive();
      const result = sanitizeDocxHosts(body, styles, limits, approvedImages);
      let html = result.html;
      let css = result.css;
      context.own(() => { html = ''; css = ''; });
      await releaseHosts();
      context.assertActive();
      return {
        format: 'docx',
        get html() { return html; }, get css() { return css; },
        scopeClass: result.scopeClass, dispose: context.dispose,
      };
    } finally {
      // renderAsync cannot be forcibly cancelled; its late nodes belong to this operation, never the next.
      for (const host of [body, styles]) {
        for (const image of host.querySelectorAll('img')) image.removeAttribute('src');
        host.replaceChildren();
      }
    }
  });
}
