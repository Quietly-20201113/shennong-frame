import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const TITLE = '公共导出验证';
const TEXT_CONTRAST = 4.5;
const TOUCH_SIZE = 44;
const GEOMETRY_TOLERANCE = 1;
const SAME_FAMILY_HUE_TOLERANCE = 15;
const VIEWPORTS = [
  { width: 1440, height: 900 }, { width: 1024, height: 768 },
  { width: 768, height: 800 }, { width: 390, height: 844 },
  { width: 360, height: 640 }, { width: 1280, height: 360 },
];

function buttonName(text) {
  return new RegExp(`^${[...text].join('\\s*')}$`, 'u');
}

function assertSameColorFamily(actual, reference, label) {
  function hue(color) {
    const channels = color.match(/[\d.]+/gu)?.slice(0, 3).map(Number);
    assert.equal(channels?.length, 3, `${label}: expected computed RGB color`);
    const [red, green, blue] = channels;
    const high = Math.max(...channels), low = Math.min(...channels), delta = high - low;
    assert.ok(delta > 0, `${label}: primary or danger color lost its theme family`);
    const sector = high === red ? (green - blue) / delta : high === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
    return (sector * 60 + 360) % 360;
  }
  const distance = Math.abs(hue(actual) - hue(reference));
  assert.ok(Math.min(distance, 360 - distance) <= SAME_FAMILY_HUE_TOLERANCE, `${label}: local readable shade changed the theme color family`);
}

function getDialog(page, title = TITLE) {
  return page.getByRole('dialog').filter({ has: page.getByText(title, { exact: true }) });
}

async function openWorkflow(page, expect, mode) {
  await page.getByRole('button', { name: mode === 'legacy' ? '打开旧模式导出' : '打开新模式导出', exact: true }).click();
  const dialog = getDialog(page);
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toBeVisible();
  return dialog;
}

async function startWorkflow(dialog) {
  await dialog.getByRole('button', { name: buttonName('开始导出') }).click();
}

async function cancelWorkflow(page, dialog, expect) {
  await dialog.getByRole('button', { name: buttonName('取消导出') }).click();
  await expect(getDialog(page)).toHaveCount(0);
}

async function waitForStableSurface(dialog, expect) {
  await expect.poll(() => dialog.evaluate(async element => {
    const finiteAnimations = element.getAnimations({ subtree: true }).filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime));
    await Promise.all(finiteAnimations.map(animation => animation.finished.catch(() => undefined)));
    const measure = () => {
      const box = element.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height];
    };
    const first = measure();
    await new Promise(requestAnimationFrame);
    const second = measure();
    await new Promise(requestAnimationFrame);
    const third = measure();
    return element.isConnected && first.every((value, index) => Math.abs(value - second[index]) < .5 && Math.abs(value - third[index]) < .5);
  })).toBe(true);
}

async function inspectVisual(page, dialog, expect, report, label) {
  await waitForStableSurface(dialog, expect);
  const measured = await dialog.evaluate(element => {
    function box(node) {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
    }
    function parseColor(value) {
      const match = value.match(/^rgba?\(([^)]+)\)$/u);
      if (!match) throw new Error(`Unsupported computed color: ${value}`);
      const components = match[1].split(/[,\s/]+/u).filter(Boolean).map(Number);
      return [...components.slice(0, 3), components[3] ?? 1];
    }
    function blend(foreground, background) {
      return foreground.slice(0, 3).map((value, index) => value * foreground[3] + background[index] * (1 - foreground[3]));
    }
    function background(node) {
      const ancestors = [];
      for (let current = node; current; current = current.parentElement) ancestors.unshift(current);
      return ancestors.reduce((color, ancestor) => blend(parseColor(getComputedStyle(ancestor).backgroundColor), color), [255, 255, 255]);
    }
    function luminance(color) {
      const channels = color.map(value => {
        const normalized = value / 255;
        return normalized <= .04045 ? normalized / 12.92 : ((normalized + .055) / 1.055) ** 2.4;
      });
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    }
    const texts = [...element.querySelectorAll('.ant-modal-title, .sn-export-workflow__status-title, .sn-export-workflow__metrics dt, .sn-export-workflow__metrics dd, .sn-export-workflow__elapsed, .sn-export-workflow__hint, .ant-checkbox-wrapper:not(.ant-checkbox-wrapper-disabled), .ant-modal-footer button:not(:disabled)')];
    const contrasts = texts.filter(node => node.getBoundingClientRect().width > 0).map(node => {
      const style = getComputedStyle(node);
      const surface = background(node);
      const foreground = blend(parseColor(style.color), surface);
      const light = luminance(foreground), dark = luminance(surface);
      return { text: node.textContent.trim(), color: style.color, background: style.backgroundColor, ratio: (Math.max(light, dark) + .05) / (Math.min(light, dark) + .05), isPrimary: node.classList.contains('ant-btn-primary') };
    });
    const reference = document.querySelector('[data-reference="primary"]');
    const primary = element.querySelector('.ant-btn-primary');
    const inheritedPrimary = reference && primary ? {
      actual: { color: getComputedStyle(primary).color, background: getComputedStyle(primary).backgroundColor },
      reference: { color: getComputedStyle(reference).color, background: getComputedStyle(reference).backgroundColor },
    } : null;
    return {
      dialog: box(element), title: box(element.querySelector('.ant-modal-title')),
      footer: box(element.querySelector('.ant-modal-footer')),
      actions: [...element.querySelectorAll('.ant-modal-footer button')].map(node => ({ text: node.textContent.trim(), ...box(node) })),
      mobileButtons: [...element.querySelectorAll('button')].map(node => ({ text: node.textContent.trim() || node.getAttribute('aria-label'), ...box(node) })),
      viewport: { width: innerWidth, height: innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      contrasts, inheritedPrimary,
    };
  });
  report.visuals.push({ label, ...measured });
  assert.ok(measured.documentWidth <= measured.viewport.width + GEOMETRY_TOLERANCE, `${label}: document horizontal overflow`);
  assert.ok(measured.dialog.left >= -GEOMETRY_TOLERANCE && measured.dialog.right <= measured.viewport.width + GEOMETRY_TOLERANCE, `${label}: dialog horizontal overflow`);
  for (const [name, box] of [['title', measured.title], ['footer', measured.footer]]) {
    assert.ok(box.top >= -GEOMETRY_TOLERANCE && box.bottom <= measured.viewport.height + GEOMETRY_TOLERANCE, `${label}: ${name} must remain in viewport`);
  }
  const targets = measured.viewport.width <= 390 ? measured.mobileButtons : measured.actions;
  assert.ok(targets.length > 0, `${label}: missing core actions`);
  for (const target of targets) assert.ok(target.height >= TOUCH_SIZE - GEOMETRY_TOLERANCE && target.width >= TOUCH_SIZE - GEOMETRY_TOLERANCE, `${label}: ${target.text} below 44px`);
  assert.ok(measured.contrasts.length > 2, `${label}: no populated contrast sample`);
  if (measured.inheritedPrimary) assertSameColorFamily(measured.inheritedPrimary.actual.background, measured.inheritedPrimary.reference.background, label);
  for (const item of measured.contrasts) {
    if (item.ratio >= TEXT_CONTRAST) continue;
    report.contrastFailures.push({ label, ...item, threshold: TEXT_CONTRAST, classification: item.isPrimary ? 'approved-export-local-theme' : 'current-export-surface' });
  }
}

async function measureButton(locator) {
  return locator.evaluate(element => {
    function parse(value) {
      const match = value.match(/^rgba?\(([^)]+)\)$/u);
      if (!match) throw new Error(`Unsupported computed color: ${value}`);
      const channels = match[1].split(/[,\s/]+/u).filter(Boolean).map(Number);
      return [...channels.slice(0, 3), channels[3] ?? 1];
    }
    const blend = (front, back) => front.slice(0, 3).map((value, index) => value * front[3] + back[index] * (1 - front[3]));
    const ancestors = [];
    for (let node = element; node; node = node.parentElement) ancestors.unshift(node);
    const background = ancestors.reduce((back, node) => blend(parse(getComputedStyle(node).backgroundColor), back), [255, 255, 255]);
    const style = getComputedStyle(element), foreground = blend(parse(style.color), background);
    function luminance(color) {
      const channels = color.map(value => value / 255 <= .04045 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4);
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    }
    const light = luminance(foreground), dark = luminance(background), box = element.getBoundingClientRect();
    return {
      text: element.textContent.trim(), color: style.color, background: style.backgroundColor,
      ratio: (Math.max(light, dark) + .05) / (Math.min(light, dark) + .05), width: box.width, height: box.height,
      focusVisible: element.matches(':focus-visible'), outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth, boxShadow: style.boxShadow, isDanger: element.classList.contains('ant-btn-dangerous'),
    };
  });
}

async function inspectButtonStates(page, locator, expect, report, label, family) {
  await expect(locator).toHaveCount(1);
  await expect(locator).toBeVisible();
  for (const state of ['normal', 'hover', 'keyboard-focus']) {
    await page.mouse.move(0, 0);
    if (state === 'normal' && await locator.evaluate(element => element === document.activeElement)) await page.keyboard.press('Tab');
    if (state === 'hover') await locator.hover();
    if (state === 'keyboard-focus') {
      await locator.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(locator).toBeFocused();
    }
    await waitForStableSurface(locator, expect);
    const measured = await measureButton(locator);
    report.buttonStates.push({ label, state, ...measured });
    assert.ok(measured.width >= TOUCH_SIZE - GEOMETRY_TOLERANCE && measured.height >= TOUCH_SIZE - GEOMETRY_TOLERANCE, `${label}/${state}: action below 44px`);
    if (state === 'keyboard-focus') {
      assert.equal(measured.focusVisible, true, `${label}: keyboard focus must be visible`);
      assert.ok(measured.outlineStyle !== 'none' && Number.parseFloat(measured.outlineWidth) > 0 || measured.boxShadow !== 'none', `${label}: missing focus indicator`);
    }
    if (family) assertSameColorFamily(family.kind === 'primary' ? measured.background : measured.color, family.color, `${label}/${state}`);
    if (family?.kind === 'danger') assert.equal(measured.isDanger, true, `${label}: danger semantics were removed`);
    if (measured.ratio < TEXT_CONTRAST) report.contrastFailures.push({ label, state, ...measured, threshold: TEXT_CONTRAST, classification: 'approved-export-local-theme' });
  }
}

async function readOrdinaryButtons(page) {
  return page.locator('[data-reference]').evaluateAll(elements => elements.map(element => {
    const style = getComputedStyle(element);
    return { kind: element.getAttribute('data-reference'), color: style.color, background: style.backgroundColor, border: style.borderColor };
  }));
}

export function createExportCases(expect) {
  const cases = [
    {
      name: 'legacy-defaults-keyboard-download', theme: 'light', expectedDownloads: 1,
      async run(page) {
        const dialog = await openWorkflow(page, expect, 'legacy');
        await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeChecked();
        await expect(dialog.getByRole('checkbox', { name: '数量', exact: true })).not.toBeChecked();
        await expect(dialog.getByRole('checkbox', { name: '受限字段', exact: true })).toBeDisabled();
        await dialog.getByRole('checkbox', { name: '数量', exact: true }).focus();
        await page.keyboard.press('Space');
        await dialog.getByRole('checkbox', { name: '名称', exact: true }).focus();
        await page.keyboard.press('Space');
        await startWorkflow(dialog);
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().runs[0].fieldKeys), ['quantity']);
        assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
        await page.evaluate(() => window.exportFixture.reportLegacy(0, 45));
        await expect(dialog.getByRole('progressbar')).toContainText('45%');
        const downloadPromise = page.waitForEvent('download');
        await page.evaluate(() => window.exportFixture.resolve(0));
        const download = await downloadPromise;
        assert.equal(download.suggestedFilename(), '公共导出.csv');
        assert.equal((await readFile(await download.path())).toString('utf8'), '数量\r\n2\r\n');
        await expect(dialog.getByRole('status')).toHaveText('文件已生成，已发起下载');
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().completed), ['公共导出.csv']);
      },
    },
    {
      name: 'legacy-failure-manual-retry', theme: 'light', expectedDownloads: 1,
      async run(page) {
        const dialog = await openWorkflow(page, expect, 'legacy');
        await startWorkflow(dialog);
        await page.evaluate(() => window.exportFixture.reject(0));
        await expect(dialog.getByRole('alert')).toContainText('示例导出暂不可用，请重试');
        await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeEnabled();
        await dialog.getByRole('button', { name: buttonName('重新导出') }).click();
        await expect.poll(() => page.evaluate(() => window.exportFixture.snapshot().runs.length)).toBe(2);
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().runs.map(run => run.fieldKeys)), [['name'], ['name']]);
        const downloadPromise = page.waitForEvent('download');
        await page.evaluate(() => window.exportFixture.resolve(1));
        const download = await downloadPromise;
        assert.equal((await readFile(await download.path())).toString('utf8'), '名称\r\n示例\r\n');
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().failures), ['示例导出暂不可用，请重试']);
      },
    },
    {
      name: 'structured-metrics-minimize-and-unknown-generation', theme: 'light',
      async run(page) {
        let dialog = await openWorkflow(page, expect, 'extended');
        await startWorkflow(dialog);
        await page.evaluate(() => window.exportFixture.report(0, { stage: 'read', percent: 32, completedPages: 64, totalPages: 200, completedRecords: 32000, totalRecords: 100000, generatedRows: 48500 }));
        await expect(dialog.getByText('32,000 / 100,000 条', { exact: true })).toBeVisible();
        await expect(dialog.getByText('64 / 200 页', { exact: true })).toBeVisible();
        await expect(dialog.getByText('48,500 行', { exact: true })).toBeVisible();
        await expect(dialog.getByRole('progressbar')).toContainText('32%');
        await dialog.getByRole('button', { name: buttonName('收起并继续') }).click();
        await expect(getDialog(page)).toHaveCount(0);
        const strip = page.getByRole('region', { name: `${TITLE}进度`, exact: true });
        await expect(strip).toBeVisible();
        await page.getByRole('button', { name: '继续当前页面操作', exact: true }).click();
        await expect(page.getByRole('status', { name: '当前页面操作次数' })).toHaveText('页面操作次数：1');
        await page.getByRole('button', { name: '切换窄容器', exact: true }).click();
        assert.equal(await strip.evaluate(element => element.scrollWidth <= element.clientWidth), true);
        assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs.length), 1);
        assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().openEvents), []);
        await strip.getByRole('button', { name: buttonName('展开查看') }).click();
        dialog = getDialog(page);
        await expect(dialog.getByText('48,500 行', { exact: true })).toBeVisible();
        await page.evaluate(() => window.exportFixture.report(0, { stage: 'write' }));
        await expect(dialog.getByRole('status')).toHaveText('生成导出文件');
        await expect(dialog.getByRole('progressbar')).toHaveCount(0);
        await expect(dialog).not.toContainText('99%');
        await cancelWorkflow(page, dialog, expect);
        await page.evaluate(() => window.exportFixture.configure({ stage: false, records: false, pages: false, generatedRows: false, elapsed: false, percent: false, minimize: false, confirmLeave: false }));
        dialog = await openWorkflow(page, expect, 'extended');
        await startWorkflow(dialog);
        await page.evaluate(() => window.exportFixture.report(1, { stage: 'read', percent: 32, completedRecords: 32000, totalRecords: 100000 }));
        await expect(dialog.getByRole('progressbar')).toHaveCount(0);
        await expect(dialog.getByText('已读取记录', { exact: true })).toHaveCount(0);
        await expect(dialog.getByText('已完成页数', { exact: true })).toHaveCount(0);
        await expect(dialog.getByText('已生成行数', { exact: true })).toHaveCount(0);
        await expect(dialog.getByText(/已用时/u)).toHaveCount(0);
        await expect(dialog.getByRole('button', { name: buttonName('收起并继续') })).toHaveCount(0);
        await cancelWorkflow(page, dialog, expect);
      },
    },
  ];
  cases.push({
    name: 'cancel-close-reopen-and-stale-callbacks', theme: 'light',
    async run(page) {
      let dialog = await openWorkflow(page, expect, 'extended');
      await startWorkflow(dialog);
      await cancelWorkflow(page, dialog, expect);
      await page.evaluate(async () => {
        window.exportFixture.report(0, { stage: 'read', percent: 99, completedRecords: 99999 });
        window.exportFixture.resolve(0);
        await Promise.resolve();
        await Promise.resolve();
      });
      assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().completed), []);
      dialog = await openWorkflow(page, expect, 'extended');
      await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeChecked();
      await expect(dialog.getByRole('checkbox', { name: '数量', exact: true })).not.toBeChecked();
      await startWorkflow(dialog);
      await cancelWorkflow(page, dialog, expect);
      dialog = await openWorkflow(page, expect, 'extended');
      await startWorkflow(dialog);
      await page.evaluate(async () => {
        window.exportFixture.report(2, { stage: 'prepare' });
        window.exportFixture.report(1, { stage: 'read', percent: 99 });
        window.exportFixture.reject(1);
        await Promise.resolve();
        await Promise.resolve();
      });
      await expect(dialog.getByRole('status')).toHaveText('准备导出');
      await expect(dialog.getByRole('progressbar')).toHaveCount(0);
      await expect(dialog.getByText('已读取记录', { exact: true })).toHaveCount(0);
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeDisabled();
      assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().runs.map(run => run.aborted)), [true, true, false]);
      assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().failures), []);
      await cancelWorkflow(page, dialog, expect);
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
    },
  });
  cases.push({
    name: 'route-leave-stay-interrupt-and-listener-cleanup', theme: 'light',
    async run(page) {
      let dialog = await openWorkflow(page, expect, 'extended');
      await startWorkflow(dialog);
      await page.evaluate(() => window.exportFixture.report(0, { stage: 'read', completedRecords: 500 }));
      await expect(dialog.getByText('500 条', { exact: true })).toBeVisible();
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), true);
      await dialog.getByRole('button', { name: buttonName('收起并继续') }).click();
      await expect(getDialog(page)).toHaveCount(0);
      await page.getByRole('link', { name: '离开导出页面', exact: true }).click();
      let leave = getDialog(page, '离开将中断导出');
      await expect(leave).toBeVisible();
      await leave.getByRole('button', { name: buttonName('留在当前页面') }).click();
      await expect(getDialog(page, '离开将中断导出')).toHaveCount(0);
      await expect(page).toHaveURL(/#\/export$/u);
      assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs[0].aborted), false);
      await page.getByRole('link', { name: '离开导出页面', exact: true }).click();
      leave = getDialog(page, '离开将中断导出');
      await expect(leave).toBeVisible();
      await leave.getByRole('button', { name: buttonName('中断并离开') }).click();
      await expect(page.getByRole('heading', { name: '已离开导出页面', exact: true })).toBeVisible();
      assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs[0].aborted), true);
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
      await page.evaluate(async () => {
        window.exportFixture.report(0, { stage: 'finish', percent: 100 });
        window.exportFixture.resolve(0);
        await Promise.resolve();
        await Promise.resolve();
      });
      assert.deepEqual(await page.evaluate(() => window.exportFixture.snapshot().completed), []);
      await page.getByRole('link', { name: '返回导出验证', exact: true }).click();
      dialog = await openWorkflow(page, expect, 'extended');
      await expect(dialog.getByRole('checkbox', { name: '名称', exact: true })).toBeChecked();
      await expect(dialog.getByRole('checkbox', { name: '数量', exact: true })).not.toBeChecked();
      await startWorkflow(dialog);
      await cancelWorkflow(page, dialog, expect);
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
    },
  });
  cases.push({
    name: 'legacy-route-unmount-adds-no-guard', theme: 'light',
    async run(page) {
      const dialog = await openWorkflow(page, expect, 'legacy');
      await startWorkflow(dialog);
      const destination = new URL(page.url());
      destination.hash = '/other';
      await page.goto(destination.href);
      await expect(page.getByRole('heading', { name: '已离开导出页面', exact: true })).toBeVisible();
      assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs[0].aborted), true);
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
      await expect(getDialog(page, '离开将中断导出')).toHaveCount(0);
    },
  });
  for (const theme of ['light', 'dark']) for (const viewport of VIEWPORTS) {
    cases.push({
      name: `visual-${theme}-${viewport.width}x${viewport.height}`, theme, viewport,
      async run(page, report) {
        const dialog = await openWorkflow(page, expect, 'extended');
        await inspectVisual(page, dialog, expect, report, `${theme}-${viewport.width}x${viewport.height}-selection`);
        await startWorkflow(dialog);
        await page.evaluate(() => window.exportFixture.report(0, { stage: 'read', percent: 32, completedRecords: 32000, totalRecords: 100000, completedPages: 64, totalPages: 200, generatedRows: 48500 }));
        await expect(dialog.getByRole('progressbar')).toContainText('32%');
        await inspectVisual(page, dialog, expect, report, `${theme}-${viewport.width}x${viewport.height}-running`);
        await dialog.getByRole('button', { name: buttonName('收起并继续') }).focus();
        await page.keyboard.press('Tab');
        const cancel = dialog.getByRole('button', { name: buttonName('取消导出') });
        await expect(cancel).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(getDialog(page)).toHaveCount(0);
      },
    });
  }
  for (const theme of ['light', 'dark']) cases.push({
    name: `button-theme-${theme}-deep-green`, theme,
    async run(page, report) {
      const input = await page.evaluate(() => window.exportFixture.snapshot().themeInput);
      assert.equal(input.builtinType, 'deep-green');
      assert.equal(input.mode, theme);
      await page.mouse.move(0, 0);
      const ordinary = await readOrdinaryButtons(page);
      const primary = { kind: 'primary', color: ordinary.find(item => item.kind === 'primary').background };
      const danger = { kind: 'danger', color: ordinary.find(item => item.kind === 'danger').color };
      const inspect = (container, text, family, scope = 'dialog') => inspectButtonStates(page, container.getByRole('button', { name: buttonName(text) }), expect, report, `${theme}/${scope}/${text}`, family);
      let dialog = await openWorkflow(page, expect, 'extended');
      await inspect(dialog, '开始导出', primary);
      await inspect(dialog, '取消');
      await startWorkflow(dialog);
      await page.evaluate(() => window.exportFixture.report(0, { stage: 'read', completedRecords: 500 }));
      await inspect(dialog, '收起并继续');
      await inspect(dialog, '取消导出');
      await dialog.getByRole('button', { name: buttonName('收起并继续') }).click();
      await expect(getDialog(page)).toHaveCount(0);
      const strip = page.getByRole('region', { name: `${TITLE}进度`, exact: true });
      await inspect(strip, '展开查看', undefined, 'strip');
      await inspect(strip, '取消导出', undefined, 'strip');
      await strip.getByRole('button', { name: buttonName('展开查看') }).click();
      dialog = getDialog(page);
      await page.evaluate(() => window.exportFixture.reject(0));
      await expect(dialog.getByRole('alert')).toContainText('示例导出暂不可用，请重试');
      await inspect(dialog, '重新导出');
      await dialog.getByRole('button', { name: buttonName('重新导出') }).click();
      await expect.poll(() => page.evaluate(() => window.exportFixture.snapshot().runs.length)).toBe(2);
      await dialog.getByRole('button', { name: buttonName('收起并继续') }).click();
      await expect(getDialog(page)).toHaveCount(0);
      await page.getByRole('link', { name: '离开导出页面', exact: true }).click();
      const leave = getDialog(page, '离开将中断导出');
      await expect(leave).toBeVisible();
      await inspect(leave, '留在当前页面', undefined, 'leave-confirmation');
      await inspect(leave, '中断并离开', danger, 'leave-confirmation');
      await page.mouse.move(0, 0);
      const after = await readOrdinaryButtons(page);
      report.ordinaryButtonIsolation.push({ theme, input, before: ordinary, after });
      assert.deepEqual(after, ordinary, `${theme}: export-local theme polluted ordinary buttons`);
      await leave.getByRole('button', { name: buttonName('留在当前页面') }).click();
      await expect(getDialog(page, '离开将中断导出')).toHaveCount(0);
      await page.getByRole('link', { name: '离开导出页面', exact: true }).click();
      await getDialog(page, '离开将中断导出').getByRole('button', { name: buttonName('中断并离开') }).click();
      await expect(page.getByRole('heading', { name: '已离开导出页面', exact: true })).toBeVisible();
      assert.equal(await page.evaluate(() => window.exportFixture.snapshot().runs[1].aborted), true);
      assert.equal(await page.evaluate(() => window.exportFixture.beforeUnloadPrevented()), false);
    },
  });
  return cases;
}

export { buttonName, cancelWorkflow, getDialog, inspectVisual, openWorkflow, startWorkflow, VIEWPORTS, waitForStableSurface };
