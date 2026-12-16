import { expect, test } from './fixtures/harness';

/** REQ-377 — L4S: predict, run three senders, read the trade-off (TC-1833). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1833, TC-3633: a wrong prediction is marked; only L4S is both full and short-queued, and its chart stays low', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/l4s');
  await expect(page.getByTestId('l4s-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('l4s-results')).toHaveCount(0);
  await page.getByTestId('l4s-guess-50').click();
  await page.getByTestId('l4s-reveal-button').click();
  await expect(page.getByTestId('l4s-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('l4s-reveal')).toContainText('125 の半分は 62');
  await expect(page.getByTestId('l4s-row-l4s')).toContainText('98.5 %');
  await expect(page.getByTestId('l4s-row-classic-deep')).toContainText('/ 20 ms');
  await expect(page.getByTestId('l4s-row-classic-shallow')).toContainText('86.6 %');
  await expect(page.getByTestId('l4s-chart')).toHaveAttribute('aria-label', /最大 20 ms/);
  await page.getByTestId('l4s-show-l4s').click();
  await expect(page.getByTestId('l4s-chart')).toHaveAttribute('aria-label', /最大 2 ms/);
});

test('TC-2667, TC-2736, TC-2808: after the reveal and an estimate, an 80-packet classic buffer reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/l4s');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('l4s-guess-62').click();
  await page.getByTestId('l4s-reveal-button').click();
  const first = page.getByTestId('challenge-classic-full');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-classic-full-hint')).toHaveCount(0);
  await page.getByTestId('challenge-classic-full-hint-button').click();
  await expect(page.getByTestId('challenge-classic-full-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-classic-full-estimate-question')).toContainText('99 %');
  await page.getByTestId('challenge-classic-full-estimate-input').fill('100');
  await page.getByTestId('challenge-classic-full-estimate-set').click();
  await page.getByTestId('l4s-buffer').fill('70');
  await expect(page.getByTestId('l4s-mine')).toHaveAttribute('data-used', '98.6');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('l4s-buffer').fill('80');
  await expect(page.getByTestId('l4s-mine')).toHaveAttribute('data-used', '99.3');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-classic-full-why')).toBeVisible();
  await expect(page.getByTestId('challenge-classic-full-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2785, TC-2805, TC-2806: an L4S sender that ignores loss behind a 10-packet buffer that does not mark ECN drops 33,750 packets, and restoring the rule brings back the shown sender', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/l4s');
  await page.getByTestId('l4s-guess-62').click();
  await page.getByTestId('l4s-reveal-button').click();
  await expect(page.getByTestId('l4s-mine')).toHaveAttribute('data-worst', '20');

  const toggle = page.getByTestId('rulebreak-l4s-toggle');
  await expect(toggle).toBeDisabled();
  await page.getByTestId('rulebreak-l4s-guess-nothing').click();
  await toggle.click();
  await expect(page.getByTestId('rulebreak-l4s-result')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('rulebreak-l4s-with')).toContainText('22');
  await expect(page.getByTestId('rulebreak-l4s-without')).toContainText('33,750');
  await expect(page.getByTestId('rulebreak-l4s-without')).toContainText('695');
  await expect(page.getByTestId('rulebreak-l4s-protects')).toBeVisible();
  await expect(page.getByTestId('l4s-mine')).toContainText('33,750');
  // TC-2805: the chart now plots the window running away, under its own label.
  await expect(page.getByTestId('l4s-chart')).toHaveAttribute('data-metric', 'window');
  await expect(page.getByTestId('l4s-chart')).toHaveAttribute('aria-label', /695 パケット/);
  await expect(page.getByTestId('l4s-shown')).toHaveText('表示中：L4S（損失を無視）');

  await toggle.click();
  await expect(page.getByTestId('rulebreak-l4s-result')).toHaveCount(0);
  await expect(page.getByTestId('l4s-chart')).toHaveAttribute('data-metric', 'delay');
  await expect(page.getByTestId('l4s-mine')).toHaveAttribute('data-worst', '20');
});
