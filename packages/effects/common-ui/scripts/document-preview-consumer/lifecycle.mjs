import assert from 'node:assert/strict';
import { assertReleased, openReady, readSnapshot } from './checks.mjs';

export async function verifyLifecycle(page, expect) {
  const checkpoints = [];
  await openReady(page, expect, 'docx');
  const ready = (await readSnapshot(page)).counts.ready;
  await page.evaluate(() => window.jointPreview.replace('xlsx'));
  await expect.poll(async () => (await readSnapshot(page)).counts.ready).toBeGreaterThan(ready);
  await expect(page.locator('.sn-document-preview table')).toBeVisible();
  await expect.poll(async () => {
    const entries = (await readSnapshot(page)).entries;
    return entries.slice(0, -1).every((entry) => entry.disposed && entry.payload === 0);
  }).toBe(true);
  checkpoints.push({ flow: 'replace', resources: await readSnapshot(page) });
  await page.evaluate(() => window.jointPreview.deactivate());
  checkpoints.push({ flow: 'deactivate', resources: await assertReleased(page, expect) });
  await page.evaluate(() => window.jointPreview.reactivate());
  await openReady(page, expect, 'docx');
  await page.evaluate(() => window.jointPreview.close());
  await assertReleased(page, expect);
  const before = await readSnapshot(page);
  await page.evaluate(() => { window.jointPreview.holdNextRead(); return window.jointPreview.open('docx'); });
  await expect(page.getByRole('status')).toContainText('文件读取中');
  await page.evaluate(() => window.jointPreview.close());
  await openReady(page, expect, 'xlsx');
  await page.evaluate(() => window.jointPreview.releaseRead());
  await expect.poll(async () => (await readSnapshot(page)).counts.reads).toBe(before.counts.reads + 2);
  assert.equal((await readSnapshot(page)).counts.ready, before.counts.ready + 1);
  assert.equal((await readSnapshot(page)).counts.errors, before.counts.errors);
  await expect(page.locator('.sn-document-preview table')).toBeVisible();
  checkpoints.push({ flow: 'close-pending-read-reopen', resources: await readSnapshot(page) });
  await page.evaluate(() => window.jointPreview.close());
  await assertReleased(page, expect);
  for (const format of ['docx', 'xlsx']) {
    const baseline = await readSnapshot(page);
    await page.evaluate((format) => window.jointPreview.open(format, { maxBytes: 1 }), format);
    await expect(page.getByText('文件暂时无法查看，请重试或下载原文件', { exact: true })).toBeVisible();
    assert.equal((await readSnapshot(page)).entries.length, baseline.entries.length, 'Byte-budget rejection must occur before engine creation');
    await page.evaluate(() => window.jointPreview.setLimits(undefined));
    await expect.poll(async () => (await readSnapshot(page)).counts.ready).toBeGreaterThan(baseline.counts.ready);
    await page.evaluate(() => window.jointPreview.close());
    checkpoints.push({ flow: `${format}-budget-restore-auto-read`, resources: await assertReleased(page, expect) });
    const retryBaseline = await readSnapshot(page);
    await page.evaluate((format) => { window.jointPreview.failNextRead(); return window.jointPreview.open(format); }, format);
    await expect(page.getByText('文件暂时无法查看，请重试或下载原文件', { exact: true })).toBeVisible();
    assert.equal((await readSnapshot(page)).counts.errors, retryBaseline.counts.errors + 1);
    assert.equal((await readSnapshot(page)).entries.length, retryBaseline.entries.length, 'Failed source read cannot create engine');
    await page.getByRole('button', { name: '重新查看', exact: true }).click();
    await expect.poll(async () => (await readSnapshot(page)).counts.ready).toBe(retryBaseline.counts.ready + 1);
    assert.equal((await readSnapshot(page)).counts.reads, retryBaseline.counts.reads + 2);
    await expect(page.locator(format === 'docx' ? '.sn-document-preview iframe' : '.sn-document-preview table')).toBeVisible();
    await page.evaluate(() => window.jointPreview.close());
    checkpoints.push({ flow: `${format}-failed-read-button-retry`, resources: await assertReleased(page, expect) });
  }
  const pdfBaseline = await readSnapshot(page);
  await page.evaluate(() => window.jointPreview.open('pdf'));
  await expect(page.getByText('文件暂时无法查看，请重试或下载原文件', { exact: true })).toBeVisible();
  const pdfResult = await readSnapshot(page);
  assert.equal(pdfResult.counts.reads, pdfBaseline.counts.reads, 'Deferred PDF must not read or parse');
  assert.equal(pdfResult.entries.length, pdfBaseline.entries.length);
  assert.equal(await page.locator('.sn-document-preview canvas, .sn-document-preview iframe, .sn-document-preview table').count(), 0);
  await page.evaluate(() => window.jointPreview.close());
  await assertReleased(page, expect);
  await openReady(page, expect, 'xlsx');
  await page.evaluate(() => window.jointPreview.unmount());
  checkpoints.push({ flow: 'unmount', resources: await assertReleased(page, expect) });
  return checkpoints;
}
