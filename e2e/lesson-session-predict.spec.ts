import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** TC-3566 — the Session Inspector asks first and shows a session once its last message has stopped (REQ-652). */
test.use({ viewport: { width: 1280, height: 720 }, appLocale: 'en' });

async function predictAndSend(page: Page, guess: string) {
  await expect(page.getByTestId('session-send')).toBeDisabled();
  await page.getByTestId(`session-guess-${guess}`).click();
  await page.getByTestId('session-send').click();
  await expect(page.getByTestId('session-travelling')).toBeVisible();
  await expect(page.getByTestId('session-detail')).toHaveCount(0);
  await expect(page.getByTestId('session-verdict')).toHaveCount(0);
}

test('TC-3566: a round trip, then R2 down: each verdict and session waits for the last message', async ({
  page,
  demoPage,
}) => {
  test.setTimeout(120_000);
  await demoPage.goto('/simulation/session');
  await predictAndSend(page, 'request-lost');
  await expect(page.getByTestId('session-travelling')).toContainText('response', {
    timeout: 30_000,
  });
  const verdict = page.getByTestId('session-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'false', { timeout: 30_000 });
  await expect(verdict).toContainText('Both arrived');
  const detail = page.getByTestId('session-detail');
  await expect(detail).toContainText(/success/i);
  expect((await detail.boundingBox())!.height).toBeGreaterThan(400);

  await page
    .getByTestId('failure-toggle-list')
    .locator('[role="switch"][aria-label*="R2"]')
    .first()
    .click();
  await expect(verdict).toHaveCount(0);
  await predictAndSend(page, 'request-lost');
  await expect(verdict).toHaveAttribute('data-right', 'true', { timeout: 30_000 });
  await expect(verdict).toContainText('R2');
  await expect(detail).toContainText(/failed/i);
});
