import type { Page } from '@playwright/test';

import { expect, test } from '@playwright/test';

import { authLogin } from './common/auth';

async function loginAndOpen(page: Page, path: string) {
  await page.goto('/');
  await authLogin(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

async function expectNoHorizontalPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));

  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
}

test.describe('framework responsive contracts', () => {
  test('desktop tabs remain keyboard accessible and affixed tabs are not draggable', async ({
    page,
  }) => {
    await page.setViewportSize({ height: 900, width: 1440 });
    await loginAndOpen(page, '/demos/features/tabs');

    const tabs = page.locator('[data-tab-item="true"][role="tab"]');
    await expect(tabs.first()).toBeVisible();

    const affixedTab = page.locator('[data-tab-item="true"].affix-tab').first();
    await expect(affixedTab).not.toHaveClass(/draggable/);

    const targetTab = tabs.last();
    await targetTab.focus();
    await targetTab.press('Enter');
    await expect(targetTab).toHaveAttribute('aria-selected', 'true');
    await expectNoHorizontalPageOverflow(page);
  });

  test('mobile tabs, modal and drawer stay inside the viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ height: 844, width: 390 });
    await loginAndOpen(page, '/demos/features/tabs');
    await expectNoHorizontalPageOverflow(page);

    await page.goto('/examples/modal');
    await page
      .getByRole('button', { exact: true, name: '打开弹窗' })
      .first()
      .click();

    const modal = page.getByRole('dialog').last();
    await expect(modal).toBeVisible();
    await expect(modal).toHaveClass(/size-full/);
    await expectNoHorizontalPageOverflow(page);

    await page.keyboard.press('Escape');
    await page.goto('/examples/drawer');
    await page
      .getByRole('button', { exact: true, name: '右侧打开' })
      .first()
      .click();

    const drawer = page.getByRole('dialog').last();
    await expect(drawer).toBeVisible();
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    await expect
      .poll(async () => {
        const drawerBox = await drawer.boundingBox();
        return drawerBox ? drawerBox.x + drawerBox.width : Infinity;
      })
      .toBeLessThanOrEqual(viewportWidth + 1);
    const drawerBox = await drawer.boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(drawerBox!.x).toBeGreaterThanOrEqual(0);
    await expectNoHorizontalPageOverflow(page);
  });
});
