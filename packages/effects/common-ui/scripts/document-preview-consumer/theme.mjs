import assert from 'node:assert/strict';

const MIN_TEXT_CONTRAST = 4.5;
const variables = ['--sn-document-preview-text', '--sn-document-preview-text-secondary', '--sn-document-preview-border', '--sn-document-preview-bg-container'];
function parseColor(color) {
  const channels = color.match(/[\d.]+/g)?.map(Number);
  assert(channels && channels.length >= 3 && channels.every(Number.isFinite), `Invalid computed color ${color}`);
  return [...channels.slice(0, 3), channels[3] ?? 1];
}
export function textContrast(color, background) {
  const foreground = parseColor(color), base = parseColor(background);
  assert.equal(base[3], 1, 'Cell background must be opaque');
  const luminance = (rgb) => rgb.slice(0, 3).map((value) => value / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const composed = foreground.slice(0, 3).map((value, index) => foreground[3] * value + (1 - foreground[3]) * base[index]);
  const values = [luminance(composed), luminance(base)].sort((left, right) => right - left);
  return (values[0] + .05) / (values[1] + .05);
}
export async function verifyTheme(page, expect, format) {
  const before = await page.evaluate(() => window.jointPreview.snapshot().counts.reads);
  const original = format === 'docx' ? await page.locator('.sn-document-preview iframe').getAttribute('srcdoc') : undefined;
  const results = [];
  for (const mode of ['light', 'dark', 'light']) {
    await page.evaluate((mode) => window.jointPreview.setTheme(mode), mode);
    await expect.poll(async () => page.evaluate((variables) => {
      const root = document.querySelector('.sn-document-preview'), probe = document.querySelector('[data-theme-tokens]');
      return JSON.stringify(variables.map((name) => root.style.getPropertyValue(name))) === probe.getAttribute('data-theme-tokens');
    }, variables)).toBe(true);
    const colors = await page.evaluate((variables) => {
      const root = document.querySelector('.sn-document-preview'), probe = document.querySelector('[data-theme-tokens]');
      const reference = getComputedStyle(probe);
      const cells = [...root.querySelectorAll('td, thead th, tbody th')].map((cell) => {
        const style = getComputedStyle(cell);
        return { color: style.color, background: style.backgroundColor, border: style.borderTopColor };
      });
      const noticeElement = root.querySelector('.sn-document-preview__notice');
      let notice;
      if (noticeElement) {
        let backgroundElement = noticeElement;
        let background = getComputedStyle(backgroundElement).backgroundColor;
        const paint = [];
        const collectPaint = (element) => {
          const style = getComputedStyle(element);
          paint.push({ className: element.className, backgroundImage: style.backgroundImage, opacity: style.opacity, filter: style.filter, backdropFilter: style.backdropFilter, mixBlendMode: style.mixBlendMode });
        };
        collectPaint(backgroundElement);
        while ((background === 'transparent' || background === 'rgba(0, 0, 0, 0)') && backgroundElement.parentElement) {
          backgroundElement = backgroundElement.parentElement;
          background = getComputedStyle(backgroundElement).backgroundColor;
          collectPaint(backgroundElement);
        }
        notice = { color: getComputedStyle(noticeElement).color, background, backgroundSource: backgroundElement.className, paint, text: noticeElement.textContent };
      }
      return { variables: variables.map((name) => root.style.getPropertyValue(name)), color: getComputedStyle(root).color, expectedColor: reference.color, expectedBackground: reference.backgroundColor, expectedBorder: reference.borderTopColor, cells, notice };
    }, variables);
    assert.equal(colors.color, colors.expectedColor, 'Preview text must use actual provider token');
    let minContrast, noticeContrast;
    if (format === 'xlsx') {
      assert(colors.cells.length > 0, 'Theme checks require actual parsed workbook cells');
      for (const cell of colors.cells) {
        assert.equal(cell.color, colors.expectedColor);
        assert.equal(cell.background, colors.expectedBackground);
        assert.equal(cell.border, colors.expectedBorder);
      }
      minContrast = Math.min(...colors.cells.map((cell) => textContrast(cell.color, cell.background)));
      assert(minContrast >= MIN_TEXT_CONTRAST, 'Workbook header/body text contrast below 4.5');
      assert(colors.notice, 'Require the actual workbook format notice');
      await expect(page.locator('.sn-document-preview__notice')).toBeVisible();
      assert.equal(colors.notice.text, '仅显示单元格内容，不保留原表格格式；完整样式请下载查看。');
      assert.equal(colors.notice.color, colors.expectedColor, 'Workbook notice must use the actual primary provider token');
      assert.equal(colors.notice.background, colors.expectedBackground, 'Workbook notice must have the actual opaque provider background');
      assert.equal(colors.notice.backgroundSource, 'sn-document-preview', 'The preview must own the notice background independently of its host');
      for (const paint of colors.notice.paint) {
        assert.equal(paint.backgroundImage, 'none', 'Contrast sampling supports solid backgrounds only');
        assert.equal(paint.opacity, '1', 'Contrast sampling cannot assume ancestor opacity compositing');
        assert.equal(paint.filter, 'none', 'Contrast sampling cannot assume filtered colors');
        assert.equal(paint.backdropFilter, 'none', 'Contrast sampling cannot assume backdrop filtering');
        assert.equal(paint.mixBlendMode, 'normal', 'Contrast sampling cannot assume blend modes');
      }
      noticeContrast = textContrast(colors.notice.color, colors.notice.background);
      assert(Number.isFinite(noticeContrast) && noticeContrast >= MIN_TEXT_CONTRAST, 'Workbook notice contrast below 4.5');
    } else {
      assert.equal(await page.locator('.sn-document-preview iframe').getAttribute('srcdoc'), original, 'Theme must not rewrite original DOCX');
      await expect(page.frameLocator('.sn-document-preview iframe').locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(page.frameLocator('.sn-document-preview iframe').locator('body')).toHaveCSS('color', 'rgb(34, 34, 34)');
    }
    results.push({ mode, ...colors, minContrast, noticeContrast, docxOriginalUnchanged: format === 'docx' ? true : undefined });
  }
  assert.notDeepEqual(results[0].variables, results[1].variables, 'Actual theme switch must change tokens');
  assert.deepEqual(results[0].variables, results[2].variables, 'Switching back must restore tokens');
  assert.equal(await page.evaluate(() => window.jointPreview.snapshot().counts.reads), before, 'Theme switch cannot reread the binary');
  return results;
}
