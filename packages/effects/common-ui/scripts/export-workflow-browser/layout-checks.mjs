import assert from 'node:assert/strict';

import { buttonName, cancelWorkflow, getDialog, inspectVisual, openWorkflow, startWorkflow, waitForStableSurface } from './checks.mjs';

const DESKTOP = { width: 1440, height: 900 };
const NARROW = { width: 360, height: 640 };
const LOW_HEIGHT = { width: 1280, height: 360 };
const VIEWPORT_GUTTERS = 32;
const MIN_FIELD_REM = 14;
const FIELD_GAP_REM = .75;
const MAX_COLUMNS = 4;
const GEOMETRY_TOLERANCE = 1;
const MANY_FIELDS = 48;
const SCROLL_FIELDS = 72;
const WIDTHS = [{ maximumCount: 12, width: 520 }, { maximumCount: 24, width: 760 }, { maximumCount: Infinity, width: 1000 }];

function countGridTracks(serialized) {
  const value = serialized.trim();
  if (value === 'none') return 0;
  if (!value) throw new Error('Empty grid-template-columns measurement.');
  const tracks = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character === '(') depth++;
    else if (character === ')') {
      depth--;
      if (depth < 0) throw new Error(`Unbalanced grid-template-columns: ${value}`);
    } else if (/\s/u.test(character) && depth === 0) {
      if (index > start) tracks.push(value.slice(start, index));
      start = index + 1;
    }
  }
  if (depth !== 0) throw new Error(`Unbalanced grid-template-columns: ${value}`);
  if (start < value.length) tracks.push(value.slice(start));
  return tracks.reduce((count, track) => {
    const repeated = /^repeat\(\s*([1-9]\d*)\s*,([\s\S]+)\)$/u.exec(track);
    if (repeated) {
      const repetitions = Number(repeated[1]);
      const expanded = repetitions * countGridTracks(repeated[2]);
      if (!Number.isSafeInteger(expanded) || expanded < 1) throw new Error(`Unsupported grid repeat: ${track}`);
      return count + expanded;
    }
    const breadth = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|fr|rem|em|%|vw|vh)|auto|min-content|max-content)$/u;
    const bounded = /^minmax\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)$/u.exec(track);
    if (breadth.test(track) || (bounded && breadth.test(bounded[1].trim()) && breadth.test(bounded[2].trim()))) return count + 1;
    throw new Error(`Unsupported grid-template-columns track: ${track}`);
  }, 0);
}

async function configureFields(page, count, longLabels = false) {
  await page.evaluate(({ count, longLabels }) => window.exportFixture.configureFields(count, longLabels), { count, longLabels });
}

async function readLayout(dialog) {
  const sample = await dialog.getByRole('group', { name: '选择导出字段', exact: true }).evaluate(group => {
    const labels = [...group.querySelectorAll('.ant-checkbox-wrapper')];
    let grid = labels[0]?.parentElement ?? group;
    while (grid !== group && getComputedStyle(grid).display !== 'grid') grid = grid.parentElement;
    const style = getComputedStyle(grid);
    const contentWidth = grid.getBoundingClientRect().width - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight) - Number.parseFloat(style.borderLeftWidth) - Number.parseFloat(style.borderRightWidth);
    const rect = group.closest('.ant-modal').getBoundingClientRect();
    const geometries = labels.map(label => {
      const box = label.getBoundingClientRect();
      return { text: label.textContent.trim(), left: box.left, right: box.right, width: box.width, clientWidth: label.clientWidth, scrollWidth: label.scrollWidth };
    });
    const tracks = style.gridTemplateColumns.trim();
    return {
      contentWidth, gap: Number.parseFloat(style.columnGap), rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
      gridTemplateColumns: tracks,
      geometricColumns: new Set(geometries.map(label => Math.round(label.left * 2) / 2)).size,
      labels: geometries, groupWidth: group.clientWidth, groupScrollWidth: group.scrollWidth,
      dialogWidth: rect.width, viewportWidth: innerWidth,
    };
  });
  return { ...sample, trackCount: countGridTracks(sample.gridTemplateColumns) };
}

async function inspectLayout(page, dialog, expect, report, label, fieldCount) {
  if (fieldCount) await inspectVisual(page, dialog, expect, report, label);
  else await waitForStableSurface(dialog, expect);
  const sample = await readLayout(dialog);
  const minimum = sample.rem * MIN_FIELD_REM;
  const gap = sample.rem * FIELD_GAP_REM;
  const capacity = Math.max(1, Math.floor((sample.contentWidth + gap) / (minimum + gap)));
  const columns = Math.min(Math.max(fieldCount, 1), capacity, MAX_COLUMNS);
  const preferredWidth = WIDTHS.find(option => fieldCount <= option.maximumCount).width;
  report.layoutSnapshots.push({ label, fieldCount, expectedColumns: columns, ...sample });
  assert.equal(sample.labels.length, fieldCount, `${label}: field controls were lost`);
  assert.equal(sample.trackCount, columns, `${label}: rendered tracks violate the independent 14rem/0.75rem/4-column contract`);
  if (fieldCount) assert.equal(sample.geometricColumns, columns, `${label}: fields do not occupy the expected tracks`);
  assert.ok(Math.abs(sample.gap - gap) <= GEOMETRY_TOLERANCE, `${label}: horizontal field gap changed`);
  assert.ok(Math.abs(sample.dialogWidth - Math.min(preferredWidth, sample.viewportWidth - VIEWPORT_GUTTERS)) <= GEOMETRY_TOLERANCE, `${label}: field-count width or viewport cap changed`);
  assert.ok(sample.groupScrollWidth <= sample.groupWidth + GEOMETRY_TOLERANCE, `${label}: fields create horizontal overflow`);
  for (const field of sample.labels) assert.ok(field.scrollWidth <= field.clientWidth + GEOMETRY_TOLERANCE, `${label}: field label is clipped horizontally: ${field.text}`);
  return sample;
}

async function expectSelection(dialog, expect) {
  await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: '数量', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: '受限字段', exact: true })).not.toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: '受限字段', exact: true })).toBeDisabled();
}

async function closeIdle(page, dialog, expect) {
  await dialog.getByRole('button', { name: buttonName('取消') }).click();
  await expect(getDialog(page)).toHaveCount(0);
}

async function inspectPinned(dialog) {
  return dialog.evaluate(element => {
    function box(node) {
      if (!node) throw new Error('Missing export layout region.');
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, height: rect.height };
    }
    const status = element.querySelector('.sn-export-workflow__status');
    const scroll = element.querySelector('.sn-export-workflow__scroll');
    const progress = element.querySelector('[role="progressbar"]');
    const footer = element.querySelector('.ant-modal-footer');
    if (!scroll) throw new Error('Missing export field scroll owner.');
    return {
      status: box(status), progress: box(progress), footer: box(footer), scroll: box(scroll),
      statusInsideScroll: scroll.contains(status), scrollTop: scroll.scrollTop,
      scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight, viewportHeight: innerHeight,
    };
  });
}

function assertPinned(sample, label) {
  assert.equal(sample.statusInsideScroll, false, `${label}: progress belongs to the scrolling field region`);
  assert.ok(sample.status.bottom <= sample.scroll.top + GEOMETRY_TOLERANCE, `${label}: progress must precede fields`);
  for (const name of ['status', 'progress', 'footer']) {
    assert.ok(sample[name].top >= -GEOMETRY_TOLERANCE && sample[name].bottom <= sample.viewportHeight + GEOMETRY_TOLERANCE, `${label}: ${name} leaves the viewport`);
  }
}

async function inspectScrollOwners(dialog, label) {
  const sample = await dialog.evaluate(element => {
    const scroll = element.querySelector('.sn-export-workflow__scroll');
    const candidates = new Set([document.documentElement, document.body, element.closest('.ant-modal-wrap'), element, ...element.querySelectorAll('*')]);
    const regions = [...candidates].filter(Boolean).map(node => {
      const style = getComputedStyle(node);
      const identity = node === scroll ? '.sn-export-workflow__scroll' : node === document.documentElement ? 'document.documentElement' : node === document.body ? 'document.body' : `${node.tagName.toLowerCase()}.${String(node.className).trim().replace(/\s+/gu, '.')}`;
      return { identity, overflowY: style.overflowY, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight, isOwner: /^(auto|scroll)$/u.test(style.overflowY) && node.scrollHeight > node.clientHeight };
    });
    return { regions, owners: regions.filter(region => region.isOwner).map(region => region.identity) };
  });
  assert.deepEqual(sample.owners, ['.sn-export-workflow__scroll'], `${label}: export must have exactly one vertical scroll owner`);
  return { label, ...sample };
}

export function createExportLayoutCases(expect) {
  const cases = [];
  for (const theme of ['light', 'dark']) {
    cases.push({
      name: `adaptive-fields-${theme}`, theme, viewport: DESKTOP,
      async run(page, report) {
        for (const count of [0, 1, 2, 8, 20]) {
          await configureFields(page, count, count === 20);
          const dialog = await openWorkflow(page, expect, 'extended');
          await inspectLayout(page, dialog, expect, report, `${theme}/fields-${count}`, count);
          const start = dialog.getByRole('button', { name: buttonName('开始导出') });
          if (!count) await expect(start).toBeDisabled();
          else await expect(start).toBeEnabled();
          assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs.length), 0);
          await closeIdle(page, dialog, expect);
        }
        await configureFields(page, MANY_FIELDS, true);
        const dialog = await openWorkflow(page, expect, 'extended');
        await dialog.getByRole('checkbox', { name: '数量', exact: true }).click();
        const wide = await inspectLayout(page, dialog, expect, report, `${theme}/fields-48-wide`, MANY_FIELDS);
        await expectSelection(dialog, expect);
        assert.equal(wide.geometricColumns, MAX_COLUMNS);
        const nonFieldWidth = wide.dialogWidth - wide.contentWidth;
        const minimum = MIN_FIELD_REM * wide.rem, gap = FIELD_GAP_REM * wide.rem;
        const seenColumns = new Set([wide.geometricColumns]);
        for (const columns of [2, 3, 4]) for (const offset of [-1, 0, 1]) {
          const threshold = columns * minimum + (columns - 1) * gap;
          const width = Math.round(threshold + nonFieldWidth + VIEWPORT_GUTTERS + offset);
          await page.setViewportSize({ width, height: DESKTOP.height });
          const sample = await inspectLayout(page, dialog, expect, report, `${theme}/threshold-${columns}/${offset}`, MANY_FIELDS);
          assert.ok(Math.abs(sample.contentWidth - threshold - offset) <= GEOMETRY_TOLERANCE, `${theme}: threshold sample missed the actual field content box`);
          seenColumns.add(sample.geometricColumns);
          await expectSelection(dialog, expect);
        }
        await page.setViewportSize(NARROW);
        const narrow = await inspectLayout(page, dialog, expect, report, `${theme}/fields-48-narrow`, MANY_FIELDS);
        assert.equal(narrow.geometricColumns, 1);
        seenColumns.add(narrow.geometricColumns);
        await expectSelection(dialog, expect);
        assert.deepEqual([...seenColumns].sort(), [1, 2, 3, 4]);
        await page.setViewportSize(DESKTOP);
        await inspectLayout(page, dialog, expect, report, `${theme}/fields-48-restored`, MANY_FIELDS);
        await expectSelection(dialog, expect);
        assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs.length), 0);
        await startWorkflow(dialog);
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().runs[0].fieldKeys), ['name', 'quantity']);
        await cancelWorkflow(page, dialog, expect);
      },
    });
    cases.push({
      name: `pinned-progress-field-scroll-${theme}`, theme, viewport: { width: 1440, height: 720 },
      async run(page, report) {
        await configureFields(page, SCROLL_FIELDS, true);
        const dialog = await openWorkflow(page, expect, 'extended');
        await dialog.getByRole('checkbox', { name: '数量', exact: true }).click();
        await startWorkflow(dialog);
        await page.evaluate(() => window.exportFixture.report(0, { stage: 'read', percent: 32, completedRecords: 32000, totalRecords: 100000, completedPages: 64, totalPages: 200, generatedRows: 48500 }));
        await expect(dialog.getByRole('progressbar')).toContainText('32%');
        await inspectVisual(page, dialog, expect, report, `${theme}/before-field-scroll`);
        const before = await inspectPinned(dialog);
        assertPinned(before, `${theme}/before-scroll`);
        const ownerSamples = [await inspectScrollOwners(dialog, `${theme}/before-scroll`)];
        const scroll = dialog.locator('.sn-export-workflow__scroll');
        await expect.poll(() => scroll.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
        await scroll.hover();
        await page.mouse.wheel(0, before.scrollHeight + before.clientHeight);
        await expect.poll(() => scroll.evaluate(element => Math.abs(element.scrollTop + element.clientHeight - element.scrollHeight) <= 1)).toBe(true);
        await inspectVisual(page, dialog, expect, report, `${theme}/after-field-scroll`);
        const after = await inspectPinned(dialog);
        assertPinned(after, `${theme}/after-scroll`);
        ownerSamples.push(await inspectScrollOwners(dialog, `${theme}/after-scroll`));
        assert.ok(after.scrollTop > 0, `${theme}: actual field scroll did not occur`);
        for (const region of ['status', 'progress', 'footer']) for (const edge of ['top', 'bottom']) {
          assert.ok(Math.abs(before[region][edge] - after[region][edge]) <= GEOMETRY_TOLERANCE, `${theme}: ${region} moved with field scrolling`);
        }
        await page.setViewportSize(LOW_HEIGHT);
        await inspectVisual(page, dialog, expect, report, `${theme}/low-height-running`);
        const lowHeight = await inspectPinned(dialog);
        assertPinned(lowHeight, `${theme}/low-height-running`);
        ownerSamples.push(await inspectScrollOwners(dialog, `${theme}/low-height-running`));
        const observation = { theme, before, after, lowHeight, ownerSamples };
        report.pinnedProgress.push(observation);
        await page.evaluate(() => window.exportFixture.reject(0));
        const error = dialog.getByRole('alert');
        const retry = dialog.getByRole('button', { name: buttonName('重新导出') });
        await expect(error).toContainText('示例导出暂不可用，请重试');
        await expect(retry).toBeVisible();
        await inspectVisual(page, dialog, expect, report, `${theme}/low-height-error`);
        ownerSamples.push(await inspectScrollOwners(dialog, `${theme}/low-height-error`));
        for (const [label, locator] of [['error', error], ['retry', retry], ['footer', dialog.locator('.ant-modal-footer')]]) {
          const bounds = await locator.evaluate(element => {
            const box = element.getBoundingClientRect(), scroll = element.closest('.sn-export-workflow__scroll');
            return { top: box.top, bottom: box.bottom, viewportHeight: innerHeight, insideScroll: Boolean(scroll) };
          });
          assert.equal(bounds.insideScroll, false, `${theme}: ${label} is hidden in the field scroller`);
          assert.ok(bounds.top >= -GEOMETRY_TOLERANCE && bounds.bottom <= bounds.viewportHeight + GEOMETRY_TOLERANCE, `${theme}: ${label} is outside viewport after field scroll`);
        }
        await retry.click();
        await expect.poll(() => page.evaluate(() => window.exportFixture.snapshot().runs.length)).toBe(2);
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().runs[1].fieldKeys), ['name', 'quantity']);
        await expectSelection(dialog, expect);
        await cancelWorkflow(page, dialog, expect);
        assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs[1].aborted), true);
      },
    });
  }
  return cases;
}
