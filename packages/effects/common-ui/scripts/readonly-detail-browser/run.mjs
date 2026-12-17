import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Browser tooling is provided by the workspace root, never by the published package.
// eslint-disable-next-line n/no-extraneous-import
import { chromium } from 'playwright';
import { preview } from 'vite';

const output = new URL('../../../../../.local-packages/readonly-detail-20261015/', import.meta.url);
await mkdir(output, { recursive: true });
const server = await preview({ configFile: fileURLToPath(new URL('vite.config.ts', import.meta.url)), preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
const results = [];
const errors = [];
const startedAt = new Date().toISOString();
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object');
  await page.goto(`http://127.0.0.1:${address.port}`);
  await page.waitForFunction(() => document.querySelector('.sn-form-grid')?.dataset.formColumns === '2');
  assert.equal(await page.locator('tbody tr').count(), 5);
  assert.equal(await page.locator('dd').first().innerText(), '值:0');
  assert.equal(await page.locator('dd').nth(1).innerText(), '');
  const multilineText = await page.locator('dd').nth(2).innerText();
  assert.ok(multilineText.includes('第二行'));
  results.push('built public entry: zero/empty/multiline and conditional slot fallback');

  await page.getByRole('button', { name: '调整容器' }).click();
  await page.waitForFunction(() => document.querySelector('.sn-form-grid')?.dataset.formColumns === '1');
  const geometry = await page.locator('.sn-form-grid-item').evaluateAll((items) => items.map((item) => {
    const box = item.getBoundingClientRect();
    const gridBox = item.parentElement.getBoundingClientRect();
    return { span: item.style.gridColumn, left: box.left, right: box.right, gridLeft: gridBox.left, gridRight: gridBox.right };
  }));
  assert.ok(geometry.every((item) => item.span.includes('span 1') && item.left >= item.gridLeft && item.right <= item.gridRight + 1));
  assert.ok(await page.locator('.sn-readonly-detail__table-scroll').evaluate((element) => element.scrollWidth > element.clientWidth));
  const tableRegion = page.locator('.sn-readonly-detail__table-scroll');
  await tableRegion.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.sn-readonly-detail__table-scroll').scrollLeft > 0);
  results.push('desktop viewport with narrow content: clamped spans and keyboard horizontal scroll');
  await page.screenshot({ path: fileURLToPath(new URL('narrow-container.png', output)), fullPage: true });

  await page.getByRole('button', { name: '调整容器' }).click();
  await page.waitForFunction(() => document.querySelector('.sn-form-grid')?.dataset.formColumns === '2');
  results.push('maximize/restore content widths: 2 -> 1 -> 2 columns');
  for (const [width, columns] of [[655, '1'], [656, '2'], [1100, '2']]) {
    await page.locator('.host').evaluate((element, contentWidth) => { element.style.width = `${contentWidth}px`; }, width);
    await page.waitForFunction((expected) => document.querySelector('.sn-form-grid')?.dataset.formColumns === expected, columns);
  }
  results.push('actual content-box boundary: 655 -> 656 pixels without viewport change');

  await page.locator('.ant-pagination-item-5').click();
  const lastPageText = await page.locator('tbody').innerText();
  assert.ok(lastPageText.includes('明细-23'));
  assert.equal(await page.locator('tbody tr').count(), 3);
  await page.getByRole('button', { name: '切换记录' }).click();
  await page.waitForFunction(() => document.querySelector('.ant-pagination-item-active')?.textContent === '1');
  const firstPageText = await page.locator('tbody').innerText();
  assert.ok(firstPageText.includes('明细-1'));
  results.push('last page includes row 23; record change resets to page one');

  await page.locator('.ant-select-selector').click();
  await page.locator('.ant-select-item-option').filter({ hasText: /^10 \/ page$/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 10);
  await page.locator('.ant-pagination-item-3').click();
  assert.equal(await page.locator('tbody tr').count(), 3);
  const resizedPageText = await page.locator('tbody').innerText();
  assert.ok(resizedPageText.includes('明细-23'));
  results.push('real page-size selector still exposes the final row');

  await page.getByRole('button', { name: '切换加载' }).click();
  assert.equal(await page.locator('dd, table').count(), 0);
  await page.getByRole('button', { name: '切换加载' }).click();
  await page.getByRole('button', { name: '模拟失败' }).click();
  assert.equal(await page.locator('dd, table').count(), 0);
  assert.equal(await page.locator('#retries').innerText(), '0');
  const retry = page.getByRole('button', { name: /重\s*试/ });
  await retry.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#retries').innerText(), '1');
  await page.locator('table').waitFor();
  results.push('loading/error suppress old content; keyboard retry emits once');

  for (const viewport of [{ width: 360, height: 640 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 768, height: 800 }, { width: 1440, height: 900 }, { width: 1280, height: 360 }]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => {
      const element = document.querySelector('.sn-data-dialog-body__scroll');
      return element && element.scrollHeight > element.clientHeight;
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const pageHeight = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, viewport: innerHeight }));
    assert.ok(pageHeight.height <= pageHeight.viewport + 1, `Details must scroll inside their container: ${JSON.stringify(pageHeight)}`);
    await tableRegion.focus();
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement?.tagName === 'A'));
    await page.locator('.sn-readonly-detail__sections').focus();
    await page.locator('.sn-data-dialog-body__scroll').evaluate((element) => { element.scrollTop = 0; });
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => document.querySelector('.sn-data-dialog-body__scroll').scrollTop > 0);
    await page.locator('.sn-data-dialog-body__scroll').evaluate((element) => { element.scrollTop = element.scrollHeight; });
    assert.ok(await page.getByText('全部分录说明', { exact: true }).isVisible());
    await page.screenshot({ path: fileURLToPath(new URL(`viewport-${viewport.width}-${viewport.height}.png`, output)), fullPage: true });
    results.push(`${viewport.width}x${viewport.height}: local vertical scroll, no document overflow, keyboard access`);
  }
  assert.deepEqual(errors, []);
} finally {
  try {
    await writeFile(new URL('browser-results.json', output), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), results, errors }, null, 2));
    for (const context of browser?.contexts() ?? []) {
      await context.tracing.stop({ path: fileURLToPath(new URL('browser-final-trace.zip', output)) });
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
    }
  }
}
console.log(JSON.stringify({ passed: results.length, results, errors }, null, 2));
