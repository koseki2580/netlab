import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

const PATH = '/simulation/data-transfer';

async function transfer(page: Page, guess: 'whole' | 'part' | 'none') {
  await page.getByTestId(`transfer-guess-${guess}`).click();
  await page.getByTestId('transfer-start').click();
  await expect(page.getByTestId('transfer-verdict')).toBeVisible({ timeout: 30_000 });
}

test.describe('on a wide screen', () => {
  test.use({ viewportPreset: 'wide' });

  /**
   * TC-3133 — after the first transfer, the learner finds the largest chunk size
   * that still cuts the lesson's 56-byte message in two: 55, which leaves one
   * byte for the second chunk.
   */
  test('TC-3133: 55-byte chunks cut the original message into 55 + 1, reaching the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    await expect(page.getByTestId('challenges')).toHaveCount(0);
    await transfer(page, 'whole');

    const first = page.getByTestId('challenge-largest-two-chunks');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-largest-two-chunks-hint')).toHaveCount(0);
    await page.getByTestId('challenge-largest-two-chunks-hint-button').click();
    await expect(page.getByTestId('challenge-largest-two-chunks-hint')).toBeVisible();

    await page.getByTestId('challenge-largest-two-chunks-estimate-input').fill('50');
    await page.getByTestId('challenge-largest-two-chunks-estimate-set').click();

    await page.getByTestId('transfer-payload-config').click();
    await page.getByTestId('transfer-chunk-size').fill('55');
    await transfer(page, 'whole');

    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-largest-two-chunks-why')).toBeVisible();
    await expect(page.getByTestId('challenge-largest-two-chunks-estimate-result')).toBeVisible();
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });

  test('TC-3572: the transfer waits for a prediction and its status for the packet; with a router down nothing arrives', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    const start = page.getByTestId('transfer-start');
    await expect(start).toBeDisabled();
    await page.getByTestId('transfer-guess-part').click();
    await start.click();
    await expect(page.getByTestId('transfer-travelling')).toBeVisible();
    await expect(page.getByTestId('transfer-message')).not.toContainText('COMPLETE');
    await expect(page.getByTestId('transfer-verdict')).toHaveCount(0);
    const verdict = page.getByTestId('transfer-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false', { timeout: 30_000 });
    await expect(page.getByTestId('transfer-message')).toContainText('COMPLETE DELIVERY');

    await page
      .getByTestId('failure-toggle-list')
      .locator('[role="switch"][aria-label*="Router"]')
      .first()
      .click();
    await expect(verdict).toHaveCount(0);
    await transfer(page, 'none');
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText('not sent again');
  });
});

test.describe('on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3573: the columns stack, the message is as wide as the screen and nothing overflows', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    await transfer(page, 'whole');
    const message = page.getByTestId('transfer-message');
    await expect(message).toContainText('すべて届いた');
    expect((await message.boundingBox())!.width).toBeGreaterThanOrEqual(380);
    const wide = await page.evaluate(
      () =>
        [...document.querySelectorAll('[data-testid="transfer-message"] *')].filter(
          (el) => el.getBoundingClientRect().right > window.innerWidth + 1,
        ).length,
    );
    expect(wide).toBe(0);
  });
});
