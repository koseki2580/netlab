import { expect, test } from './fixtures/harness';

/** TC-3581 (REQ-660) — predict one packet's time, then a burst into the link's queue. */
const DONE = { timeout: 20_000 };

test('TC-3581: one packet is predicted before any time shows, then a burst of 8 delivers 5', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/link-qos');
  const send = page.getByTestId('link-qos-burst');
  await expect(send).toBeDisabled();
  await expect(page.getByTestId('link-qos-worked')).toHaveCount(0);
  await expect(page.getByTestId('link-qos-burst-breakdown')).toHaveCount(0);
  await expect(page.getByTestId('link-qos-queue')).toHaveCount(0);

  await page.getByTestId('link-qos-guess-12').click();
  await send.click();
  await expect(send).toHaveText('Sending…');
  await expect(page.getByTestId('link-qos-burst-result')).toHaveCount(0);
  await expect(page.getByTestId('link-qos-verdict')).toHaveText(
    'You predicted 12 ms: it was 32 ms.',
    DONE,
  );
  await expect(page.getByTestId('link-qos-burst-breakdown')).toHaveText(
    'sending 12 ms + propagation 20 ms = 32 ms',
  );

  const burst = page.getByTestId('link-qos-queue-send');
  await expect(burst).toBeDisabled();
  await page.getByTestId('link-qos-queue-guess-5').click();
  await burst.click();
  const verdict = page.getByTestId('link-qos-queue-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'true');
  await expect(verdict).toContainText('5 of 8 arrive');
  await expect(verdict).toContainText('80 ms after the burst');
  await expect(
    page.getByTestId('link-qos-queue-timeline').locator('[data-dropped="true"]'),
  ).toHaveCount(3);

  // A longer queue loses nothing but takes longer; bandwidth is what shortens it.
  await page.getByTestId('link-qos-queue-size-10').click();
  await burst.click();
  await expect(verdict).toContainText('8 of 8 arrive');
  await expect(page.getByTestId('challenge-no-drop')).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-all-in-40')).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('link-qos-bandwidth').fill('10000000');
  await page.getByTestId('link-qos-apply').click();
  await expect(page.getByTestId('link-qos-unapplied')).toHaveCount(0);
  await burst.click();
  await expect(page.getByTestId('challenge-all-in-40')).toHaveAttribute('data-reached', 'true');
});
