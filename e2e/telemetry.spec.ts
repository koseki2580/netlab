import { expect, test } from './fixtures/harness';

/** REQ-382 — streaming telemetry: predict the poll's peak, then compare (TC-1863). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1863, TC-3635: the poll shows 20.7 % where the stream shows 100 %, and misses the outage ON_CHANGE reports', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/telemetry');
  await expect(page.getByTestId('telemetry-subscription')).toContainText('ON_CHANGE');
  await expect(page.getByTestId('telemetry-reveal-button')).toBeDisabled();
  await page.getByTestId('telemetry-guess-full').click();
  await page.getByTestId('telemetry-reveal-button').click();
  await expect(page.getByTestId('telemetry-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('telemetry-poll')).toHaveAttribute('data-peak', '20.7');
  await expect(page.getByTestId('telemetry-stream')).toHaveAttribute('data-peak', '100');
  // TC-3635: what each monitor recorded of the outage waits for its own answer.
  await expect(page.getByTestId('telemetry-status')).toHaveCount(0);
  await page.getByTestId('telemetry-outage-guess-polls-late').click();
  await expect(page.getByTestId('telemetry-outage-send')).toBeDisabled();
  await page.getByTestId('telemetry-outage-guess-stream-2').click();
  await page.getByTestId('telemetry-outage-send').click();
  await expect(page.getByTestId('telemetry-outage-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('telemetry-polled')).toHaveText('5:00 UP, 10:00 UP');
  await expect(page.getByTestId('telemetry-changes')).toHaveText('6:40 DOWN, 7:10 UP');
});

test('TC-2679: after the reveal, a 30-second SAMPLE interval reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/telemetry');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('telemetry-guess-fifth').click();
  await page.getByTestId('telemetry-reveal-button').click();
  const first = page.getByTestId('challenge-burst-over-half');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-burst-over-half-hint')).toHaveCount(0);
  await page.getByTestId('challenge-burst-over-half-hint-button').click();
  await expect(page.getByTestId('challenge-burst-over-half-hint')).toBeVisible();
  // TC-2835: the estimate names the number it wants.
  await expect(page.getByTestId('challenge-burst-over-half-estimate-question')).toHaveText(
    'まず予想：バーストが 50 % を超えて見える、いちばん長い SAMPLE の間隔は何秒？',
  );
  await page.getByTestId('challenge-burst-over-half-estimate-input').fill('20');
  await page.getByTestId('challenge-burst-over-half-estimate-set').click();
  await page.getByTestId('telemetry-interval-30').click();
  await expect(page.getByTestId('telemetry-stream')).toHaveAttribute('data-peak', '71.7');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-burst-over-half-why')).toBeVisible();
  await expect(page.getByTestId('challenge-burst-over-half-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3027: with a 32-bit counter the five-minute poll reads 9.2 % and 2 % while the 10-second stream stays at 100 %; restoring brings back the learner’s interval', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/telemetry');
  await page.getByTestId('telemetry-guess-fifth').click();
  await page.getByTestId('telemetry-reveal-button').click();
  // The learner's own interval, which must come back after the rule is restored.
  await page.getByTestId('telemetry-interval-60').click();
  const id = 'rulebreak-telemetry-64-bit-counter';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-nothing`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('20.7 %、13.5 %');
  await expect(page.getByTestId(`${id}-without`)).toContainText('9.2 %、2 %');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('20.7 % ではなく 9.2 %');
  await expect(page.getByTestId('telemetry-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('telemetry-rule-off')).toContainText('9.2 %、2 %');
  await expect(page.getByTestId('telemetry-poll')).toHaveAttribute('data-peak', '9.2');
  await expect(page.getByTestId('telemetry-stream')).toHaveAttribute('data-peak', '100');
  await expect(page.getByTestId('telemetry-interval-10')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('telemetry-interval-60')).toBeDisabled();
  // The reveal still describes the lesson with the rule on.
  await expect(page.getByTestId('telemetry-reveal')).toContainText('20.7 %');
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('telemetry-graphs')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('telemetry-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('telemetry-interval-60')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('telemetry-poll')).toHaveAttribute('data-peak', '20.7');
  await expect(page.getByTestId('telemetry-stream')).toHaveAttribute('data-peak', '43.3');
});
