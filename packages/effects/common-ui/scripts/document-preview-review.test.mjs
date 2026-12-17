import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as review from './document-preview-review.mjs';
import { JOINT_VIEWPORTS } from './document-preview-consumer/fixtures.mjs';

function receipt() {
  const formats = () => ['docx', 'xlsx'].map((format) => ({ format, themes: ['light', 'dark', 'light'].map((mode) => ({ mode, variables: [mode], color: mode, expectedColor: mode, expectedBackground: mode, expectedBorder: mode, cells: [{ color: mode, background: mode, border: mode }], minContrast: 7, notice: { color: mode, background: mode, text: '仅显示单元格内容，不保留原表格格式；完整样式请下载查看。' }, noticeContrast: 7, docxOriginalUnchanged: true })) }));
  return { status: 'passed', commonUiSha256: 'ui', pluginsSha256: 'plugins', traceOptions: { screenshots: true, snapshots: false, sources: true }, cases: ['/', '/design/'].flatMap((base) => JOINT_VIEWPORTS.map((viewport) => ({ base, viewport, status: 'passed', console: [], formats: formats() }))) };
}
test('independent review binds the exact supplemental receipt path and bytes', () => {
  const path = resolve('supplemental/joint-browser.json'), bytes = Buffer.from('actual report');
  const binding = { jointReceiptPath: path, jointReceiptSha256: createHash('sha256').update(bytes).digest('hex') };
  review.verifyIndependentJointBinding(binding, path, bytes);
});
for (const change of ['missing-path', 'different-path', 'different-bytes']) {
  test(`independent review rejects ${change}`, () => {
    const path = resolve('supplemental/joint-browser.json'), bytes = Buffer.from('actual report');
    const binding = { jointReceiptPath: path, jointReceiptSha256: createHash('sha256').update(bytes).digest('hex') };
    if (change === 'missing-path') delete binding.jointReceiptPath;
    if (change === 'different-path') binding.jointReceiptPath = resolve('old/joint-browser.json');
    if (change === 'different-bytes') binding.jointReceiptSha256 = 'old-report-hash';
    assert.throws(() => review.verifyIndependentJointBinding(binding, path, bytes), /Independent review must bind/);
  });
}
test('stage8 accepts only the complete same-tar console-observable receipt', () => {
  review.verifyJointConsoleReceipt(receipt(), { sha256: 'ui' }, { sha256: 'plugins' });
});
for (const [name, change] of [
  ['old report without console', (value) => { delete value.cases[0].console; }],
  ['console error including former sandbox message', (value) => { value.cases[0].console.push({ type: 'error', text: 'Blocked script execution' }); }],
  ['console warning', (value) => { value.cases[0].console.push({ type: 'warning', text: 'warning' }); }],
  ['Vue warning logged as log', (value) => { value.cases[0].console.push({ type: 'log', text: '[Vue warn]: invalid' }); }],
  ['wrong tar identity', (value) => { value.commonUiSha256 = 'another'; }],
  ['missing viewport', (value) => { value.cases.pop(); }],
  ['duplicate viewport', (value) => { value.cases[1] = value.cases[0]; }],
  ['failed case', (value) => { value.cases[0].status = 'failed'; }],
  ['snapshot injection still enabled', (value) => { value.traceOptions.snapshots = true; }],
  ['old light-only theme receipt', (value) => { delete value.cases[0].formats; }],
  ['missing dark switch', (value) => { value.cases[0].formats[1].themes.splice(1, 1); }],
  ['unreadable workbook contrast', (value) => { value.cases[0].formats[1].themes[1].minContrast = 1.2; }],
  ['unpaired header background', (value) => { value.cases[0].formats[1].themes[1].cells[0].background = 'light'; }],
  ['missing actual format notice', (value) => { delete value.cases[0].formats[1].themes[0].notice; }],
  ['secondary notice instead of primary token', (value) => { value.cases[0].formats[1].themes[0].notice.color = 'secondary'; }],
  ['notice contrast below unchanged threshold', (value) => { value.cases[0].formats[1].themes[0].noticeContrast = 4.177167; }],
  ['notice NaN contrast', (value) => { value.cases[0].formats[1].themes[0].noticeContrast = NaN; }],
  ['notice mismatched background', (value) => { value.cases[0].formats[1].themes[0].notice.background = 'another'; }],
  ['rewritten DOCX original', (value) => { value.cases[0].formats[0].themes[1].docxOriginalUnchanged = false; }],
]) {
  test(`stage8 rejects ${name}`, () => {
    const value = receipt(); change(value);
    assert.throws(() => review.verifyJointConsoleReceipt(value, { sha256: 'ui' }, { sha256: 'plugins' }));
  });
}
