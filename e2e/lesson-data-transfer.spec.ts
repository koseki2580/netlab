import { expect, test } from './fixtures/harness';

test.use({ viewportPreset: 'wide' });

const PATH = '/simulation/data-transfer';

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
  await page.getByTestId('transfer-start').click();

  const first = page.getByTestId('challenge-largest-two-chunks');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-largest-two-chunks-hint')).toHaveCount(0);
  await page.getByTestId('challenge-largest-two-chunks-hint-button').click();
  await expect(page.getByTestId('challenge-largest-two-chunks-hint')).toBeVisible();

  await page.getByTestId('challenge-largest-two-chunks-estimate-input').fill('50');
  await page.getByTestId('challenge-largest-two-chunks-estimate-set').click();

  await page.getByTestId('transfer-payload-config').click();
  await page.getByTestId('transfer-chunk-size').fill('55');
  await page.getByTestId('transfer-start').click();

  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-largest-two-chunks-why')).toBeVisible();
  await expect(page.getByTestId('challenge-largest-two-chunks-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
