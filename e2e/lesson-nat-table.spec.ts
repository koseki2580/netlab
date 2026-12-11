import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-601 — the NAT translation table sits right under the send buttons, and
 * the row the last send added is marked in words as well as colour.
 */

const N = SEL.natLesson;

test.describe('phone', () => {
  test.use({ appLocale: 'en', viewportPreset: 'phone' });

  test('TC-3438: after a send the table and its new row are on the first screen', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId(N.sendA).tap();
    const row = page.getByTestId(N.row);
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId(N.rowNew)).toHaveText('New');
    const viewport = page.viewportSize()!;
    const inView = async (part: Locator) => {
      const box = (await part.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    };
    await inView(page.getByTestId(N.tableHeading));
    await inView(row);

    // The second send's row is brought into view too, under the taller bar.
    await page.getByTestId(N.sendB).tap();
    const added = page.locator(`[data-testid="${N.row}"][data-new="true"]`);
    await expect(added).toContainText('192.168.1.20');
    await expect
      .poll(async () => {
        const box = (await added.boundingBox())!;
        return box.y >= 0 && box.y + box.height <= viewport.height;
      })
      .toBe(true);
  });
});

test.describe('desktop', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3439: the table follows the buttons and marks only the rows the last send added', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    const buttons = (await page.getByTestId(N.sendA).boundingBox())!;
    const table = (await page.getByTestId(N.table).boundingBox())!;
    // Right under the buttons: no more than the two rows of buttons between.
    expect(table.y).toBeGreaterThan(buttons.y);
    expect(table.y - (buttons.y + buttons.height)).toBeLessThan(160);

    await page.getByTestId(N.sendA).click();
    await expect(page.getByTestId(N.row)).toHaveCount(1);
    await page.getByTestId(N.sendB).click();
    const rows = page.getByTestId(N.row);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByTestId(N.rowNew)).toHaveCount(0);
    await expect(rows.nth(1).getByTestId(N.rowNew)).toHaveText('New');
    await expect(rows.nth(1)).toContainText('192.168.1.20');

    await page.getByTestId(N.reply(1024)).click();
    await expect(page.getByTestId(N.replyResult)).toBeVisible();
    await expect(page.getByTestId(N.rowNew)).toHaveCount(0);
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3439: the new row is tagged in Japanese', async ({ page, demoPage }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId(N.sendA).click();
    await expect(page.getByTestId(N.rowNew)).toHaveText('追加');
  });
});
