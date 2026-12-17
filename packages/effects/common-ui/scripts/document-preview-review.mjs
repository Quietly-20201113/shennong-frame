import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMMON_UI_PREVIEW_VERSION, verifyArtifactIdentity } from './document-preview-artifact-identity.mjs';
import { JOINT_VIEWPORTS } from './document-preview-consumer/fixtures.mjs';
import { assertConsoleClean, JOINT_TRACE_OPTIONS } from './document-preview-joint-browser.mjs';

export function verifyJointConsoleReceipt(browser, ui, plugins) {
  assert.equal(browser.status, 'passed');
  assert.equal(browser.commonUiSha256, ui.sha256);
  assert.equal(browser.pluginsSha256, plugins.sha256);
  assert.deepEqual(browser.traceOptions, JOINT_TRACE_OPTIONS);
  assert(Array.isArray(browser.cases) && browser.cases.length === 12, 'Require all twelve same-tar cases');
  const expected = ['/', '/design/'].flatMap((base) => JOINT_VIEWPORTS.map((viewport) => `${base}:${viewport.name}:${viewport.width}:${viewport.height}`));
  assert.deepEqual(browser.cases.map((entry) => `${entry.base}:${entry.viewport.name}:${entry.viewport.width}:${entry.viewport.height}`), expected);
  for (const entry of browser.cases) {
    assert.equal(entry.status, 'passed');
    assert(Array.isArray(entry.console), 'Require observable console evidence, not the old report');
    assertConsoleClean(entry.console);
    assert.deepEqual(entry.formats?.map((item) => item.format), ['docx', 'xlsx'], 'Require both real-format theme checks');
    for (const item of entry.formats) {
      assert.deepEqual(item.themes?.map((value) => value.mode), ['light', 'dark', 'light'], 'Require actual provider switching');
      assert.notDeepEqual(item.themes[0].variables, item.themes[1].variables);
      assert.deepEqual(item.themes[0].variables, item.themes[2].variables);
      for (const value of item.themes) {
        assert.equal(value.color, value.expectedColor);
        if (item.format === 'xlsx') {
          assert(value.notice && Number.isFinite(value.noticeContrast) && value.noticeContrast >= 4.5, 'Require actual notice contrast');
          assert.equal(value.notice.color, value.expectedColor, 'Notice must use actual primary token');
          assert.equal(value.notice.background, value.expectedBackground, 'Notice must use actual opaque background');
          assert.equal(value.notice.text, '仅显示单元格内容，不保留原表格格式；完整样式请下载查看。');
          assert(value.cells?.length > 0 && Number.isFinite(value.minContrast) && value.minContrast >= 4.5, 'Require measured header/body contrast');
          for (const cell of value.cells) {
            assert.equal(cell.color, value.expectedColor);
            assert.equal(cell.background, value.expectedBackground);
            assert.equal(cell.border, value.expectedBorder);
          }
        } else assert.equal(value.docxOriginalUnchanged, true);
      }
    }
  }
}
export function verifyIndependentJointBinding(review, browserPath, browserBytes) {
  assert(typeof review.jointReceiptPath === 'string' && review.jointReceiptPath, 'Independent review must bind a receipt path');
  assert.equal(resolve(review.jointReceiptPath), browserPath, 'Independent review must bind the consumed joint receipt');
  assert.equal(review.jointReceiptSha256, createHash('sha256').update(browserBytes).digest('hex'), 'Independent review must bind the exact supplemented report bytes');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
const [receiptPath, archive, pluginsReceipt, pluginsArchive, reviewPath, jointReceiptPath] = process.argv.slice(2);
assert(receiptPath && archive && pluginsReceipt && pluginsArchive && reviewPath, 'Independent review receipt is mandatory; no self-approval fallback');
const ui = verifyArtifactIdentity(receiptPath, archive, '@shennong/common-ui', COMMON_UI_PREVIEW_VERSION);
const plugins = verifyArtifactIdentity(pluginsReceipt, pluginsArchive, '@shennong/plugins', '5.7.4-document-preview.20261009.1');
const browserPath = resolve(jointReceiptPath || resolve(receiptPath, '../joint-browser.json'));
const browserBytes = readFileSync(browserPath);
const browser = JSON.parse(browserBytes.toString('utf8'));
const review = JSON.parse(readFileSync(reviewPath, 'utf8'));
verifyJointConsoleReceipt(browser, ui, plugins);
assert.equal(review.status, 'passed');
assert.equal(review.commonUiSha256, ui.sha256);
assert.equal(review.pluginsSha256, plugins.sha256);
verifyIndependentJointBinding(review, browserPath, browserBytes);
assert(typeof review.reviewer === 'string' && review.reviewer.trim() && review.reviewer !== 'self');
assert(Array.isArray(review.unresolvedMust) && review.unresolvedMust.length === 0);
console.log('Independent same-tar review receipt verified; publication not performed');
}

