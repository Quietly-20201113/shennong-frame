import assert from 'node:assert/strict';
import { verifyTheme } from './theme.mjs';

export async function readSnapshot(page) { return page.evaluate(() => window.jointPreview.snapshot()); }
export async function openReady(page, expect, format) {
  const before = await readSnapshot(page);
  await page.evaluate((format) => window.jointPreview.open(format), format);
  await expect.poll(async () => (await readSnapshot(page)).counts.ready).toBeGreaterThan(before.counts.ready);
  await expect(page.locator('.sn-document-preview')).toHaveAttribute('aria-busy', 'false');
}
export async function assertReleased(page, expect) {
  await expect.poll(async () => {
    const snapshot = await readSnapshot(page);
    return snapshot.entries.every((entry) => entry.disposed && entry.payload === 0 && !entry.cleanupFailed)
      && snapshot.native.urls === 0 && snapshot.native.workers === 0 && snapshot.native.canvases === 0
      && snapshot.hosts === 0 && snapshot.failures.length === 0;
  }).toBe(true);
  return readSnapshot(page);
}
export async function assertGeometry(page, expect, viewport) {
  const dialog = page.locator('[role="dialog"].preview-gate-dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(async () => dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1;
  })).toBe(true);
  const preview = page.locator('.sn-document-preview');
  const box = await preview.boundingBox();
  assert(box && box.width > 100 && box.height > 100 && box.y + box.height <= viewport.height + 1, 'Preview must occupy bounded parent remaining height');
  assert.equal(await preview.getByRole('button', { name: /全屏|还原/ }).count(), 0, 'Child cannot add a second maximize owner');
  const parentBody = await page.locator('.preview-gate-body').evaluate((element) => ({ height: element.clientHeight, scroll: element.scrollHeight, overflow: getComputedStyle(element).overflowY }));
  assert.equal(parentBody.overflow, 'hidden');
  assert(parentBody.scroll <= parentBody.height + 1, 'Parent body must not become a second vertical scroll owner');
}
export async function verifyDocx(page, expect) {
  const iframe = page.locator('.sn-document-preview iframe');
  await expect(iframe).toHaveAttribute('sandbox', '');
  await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
  const srcdoc = await iframe.getAttribute('srcdoc');
  assert(srcdoc.includes('Content-Security-Policy') && srcdoc.includes("default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'") && !srcdoc.includes('allow-same-origin'));
  assert(srcdoc.indexOf('Content-Security-Policy') < srcdoc.indexOf('<style>') && srcdoc.indexOf('Content-Security-Policy') < srcdoc.indexOf('<body>'), 'CSP must precede all document content');
  const frame = page.frameLocator('.sn-document-preview iframe');
  await expect(frame.locator('body')).toContainText('preview-body-29');
  await expect(frame.locator('body')).toContainText('免疫时间表：组织与养殖批次');
  await expect(frame.locator('table')).toContainText('table-left');
  await expect(frame.locator('table')).toContainText('table-right');
  await expect(frame.locator('table')).toContainText('免疫项目');
  await expect(frame.locator('table')).toContainText('计划日期：2026年10月09日');
  await expect.poll(async () => frame.locator('img').evaluateAll((images) => images.length === 2 && images.every((image) => image.complete && image.naturalWidth > 0) && images.some((image) => image.src.startsWith('data:image/png')) && images.some((image) => image.src.startsWith('data:image/jpeg')))).toBe(true);
  const handle = await iframe.elementHandle();
  const isolated = await (await handle.contentFrame()).evaluate(() => { try { void parent.document.body; return false; } catch { return true; } });
  assert.equal(isolated, true, 'Actual iframe must have opaque-origin parent isolation');
  const height = await iframe.evaluate((element) => element.getBoundingClientRect().height);
  assert(height > 100, 'Actual DOCX surface cannot collapse');
}
export async function verifyXlsx(page, expect) {
  const grid = page.locator('.sn-document-preview table');
  await expect(grid.locator('tbody tr').first()).toContainText('001');
  await expect(grid.locator('tbody tr').first()).toContainText('<img src="https://invalid.test/leak">');
  assert.equal(await grid.locator('img, a, input, textarea, [contenteditable]').count(), 0, 'Cell display must remain escaped and readonly');
  assert(await grid.locator('td, th').count() <= 3000, 'Mounted-cell budget exceeded');
  await expect(page.locator('.sn-document-preview__notice')).toHaveText('仅显示单元格内容，不保留原表格格式；完整样式请下载查看。');
  await page.getByRole('button', { name: '下一行页', exact: true }).click();
  await expect(grid).toContainText('R61C1');
  await page.getByRole('button', { name: '下一列页', exact: true }).click();
  await expect(grid).toContainText('R61C55');
  await page.locator('.sn-document-preview__sheet').click();
  await page.getByTitle('Second', { exact: true }).click();
  await expect(grid).toContainText('second-sheet');
  await expect(grid).toContainText('1970-01-01 12:00:00.000');
  await expect(grid).toContainText('TRUE');
  await expect(grid).toContainText('4');
  const viewport = await page.getByLabel('工作表内容', { exact: true }).evaluate((element) => ({ height: element.clientHeight, overflow: getComputedStyle(element).overflowY }));
  assert(viewport.height > 100 && viewport.overflow === 'auto');
}

export async function verifyViewport(page, expect, viewport) {
  const documents = [];
  for (const format of ['docx', 'xlsx']) {
    await openReady(page, expect, format);
    await assertGeometry(page, expect, viewport);
    if (format === 'docx') await verifyDocx(page, expect); else await verifyXlsx(page, expect);
    const themes = await verifyTheme(page, expect, format);
    if (viewport.maximize) {
      const button = page.locator('.preview-gate-dialog button.right-10');
      await expect(button).toBeVisible();
      await button.click();
      await expect.poll(async () => (await readSnapshot(page)).fullscreen).toBe(true);
      await expect.poll(async () => page.locator('.preview-gate-dialog').evaluate((element) => Math.round(element.getBoundingClientRect().height))).toBe(viewport.height);
      await assertGeometry(page, expect, viewport);
      await button.click();
      await expect.poll(async () => (await readSnapshot(page)).fullscreen).toBe(false);
      await assertGeometry(page, expect, viewport);
    }
    const before = (await readSnapshot(page)).counts.downloads;
    await page.getByRole('button', { name: '下载原文件', exact: true }).click();
    assert.equal((await readSnapshot(page)).counts.downloads, before + 1);
    await page.evaluate(() => window.jointPreview.close());
    documents.push({ format, themes, resources: await assertReleased(page, expect) });
  }
  return documents;
}
