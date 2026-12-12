import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3493, TC-3494 — the subnetting page asks before it shows (REQ-621,
 * REQ-622): membership is answered with はい / いいえ, the AND of a network
 * address is worked bit by bit after the answer, and the starter card marks a
 * pair's network part only once the pair is answered.
 */
const S = SEL.subnetPractice;

test.use({ viewportPreset: 'phone', appLocale: 'ja' });

/** Answer (wrongly) and move on until the current question is the one `wanted` says. */
async function reach(page: Page, wanted: () => Promise<boolean>) {
  for (let turn = 0; turn < 60; turn += 1) {
    if (await wanted()) return;
    if (await page.getByTestId('subnet-drill-restart').isVisible()) {
      await page.getByTestId('subnet-drill-restart').click();
      continue;
    }
    if (await page.getByTestId(S.drillYes).isVisible()) {
      await page.getByTestId(S.drillYes).click();
    } else {
      await page.getByTestId(S.drillInput).fill('x');
      await page.getByTestId(S.drillCheck).click();
    }
    await page.getByTestId(S.drillAdvance).click();
  }
  throw new Error('the question never came up');
}

test('TC-3493: membership is answered with はい / いいえ, and the AND is checked bit by bit', async ({
  page,
}) => {
  await page.goto('/#/learning/subnetting');
  const prompt = page.getByTestId(S.drillPrompt);
  await expect(prompt).toBeVisible();

  await reach(page, () => page.getByTestId(S.drillYes).isVisible());
  await expect(prompt).not.toContainText('yes/no');
  await expect(page.getByTestId(S.drillYes)).toHaveText('はい');
  await expect(page.getByTestId(S.drillNo)).toHaveText('いいえ');
  await expect(page.getByTestId(S.drillInput)).toHaveCount(0);
  await page.getByTestId(S.drillNo).click();
  // Right or wrong, the feedback is in Japanese; a miss names はい.
  await expect(
    page.getByTestId(S.drillCorrect).or(page.getByTestId(S.drillIncorrect)),
  ).toBeVisible();
  if (await page.getByTestId(S.drillIncorrect).isVisible()) {
    await expect(page.getByTestId(S.drillIncorrect)).toContainText('答え: はい');
  }
  await page.getByTestId(S.drillAdvance).click();

  await reach(
    page,
    async () => (await prompt.textContent())?.includes('ネットワークアドレスは') ?? false,
  );
  await expect(page.getByTestId(S.andGrid)).toHaveCount(0);
  await page.getByTestId(S.drillInput).fill('1.2.3.4');
  await page.getByTestId(S.drillCheck).click();
  const grid = page.getByTestId(S.andGrid);
  await expect(grid).toBeVisible();
  await expect(page.getByTestId(S.andCheck)).toBeDisabled();
  for (let cell = 0; cell < 8; cell += 1) await page.getByTestId(S.andCell(cell)).click();
  await page.getByTestId(S.andCheck).click();
  for (let cell = 0; cell < 8; cell += 1) {
    await expect(page.getByTestId(S.andCell(cell))).toHaveAttribute('data-mark', /right|wrong/);
  }
  await expect(page.getByTestId(S.andResult)).toContainText(' AND ');
  await expect(page.getByTestId(S.andResult)).toHaveText(/= [01]{8} = \d+$/);
  await grid.screenshot({ path: test.info().outputPath('and-grid.png') });
});

test('TC-3494: the starter card marks a network part only once its pair is answered', async ({
  page,
}) => {
  await page.goto('/#/learning/subnetting');
  const network = page.getByTestId(S.starterAddress(2, 'a')).locator('[data-part="network"]');
  await expect(network).toHaveText('10.1.5');
  const weight = () => network.evaluate((el) => Number(getComputedStyle(el).fontWeight));
  const line = () => network.evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect(await weight()).toBeLessThan(700);
  expect(await line()).not.toContain('underline');

  await page.getByTestId(S.starterSame(2)).click();
  expect(await weight()).toBeGreaterThanOrEqual(700);
  expect(await line()).toContain('underline');
  // The pairs not yet answered stay unmarked.
  const other = page.getByTestId(S.starterAddress(3, 'a')).locator('[data-part="network"]');
  expect(await other.evaluate((el) => Number(getComputedStyle(el).fontWeight))).toBeLessThan(700);
});
