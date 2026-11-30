import { expect, test } from './fixtures/harness';

/** REQ-446 — TSN: strict priority vs the 802.1Qbv time-aware shaper (TC-2587, TC-2588). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2587: under strict priority the control frame waits a whole 12.304 µs frame, 12.976 µs in all', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tsn');
  await expect(page.getByTestId('tsn-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('tsn-reveal')).toHaveCount(0);
  await expect(page.getByTestId('tsn-blocking-diagram')).toHaveCount(0);
  await page.getByTestId('tsn-guess-own').click();
  await page.getByTestId('tsn-reveal-button').click();
  await expect(page.getByTestId('tsn-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('tsn-reveal')).toHaveAttribute('data-worst', '12976');
  await expect(page.getByTestId('tsn-reveal')).toHaveAttribute('data-blocking', '12304');
  await expect(page.getByTestId('tsn-blocking-diagram')).toBeVisible();
});

test('TC-2588: 802.1Qbv bounds it to 0.672 µs, and hops, rate and preemption change the table', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tsn');
  await page.getByTestId('tsn-guess-blocked').click();
  await page.getByTestId('tsn-reveal-button').click();
  await expect(page.getByTestId('tsn-reveal')).toHaveAttribute('data-right', 'true');

  await expect(page.getByTestId('tsn-qbv-reveal-button')).toBeDisabled();
  await page.getByTestId('tsn-qbv-guess-blocked').click();
  await page.getByTestId('tsn-qbv-reveal-button').click();
  await expect(page.getByTestId('tsn-qbv-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('tsn-qbv-reveal')).toHaveAttribute('data-worst', '672');
  await expect(page.getByTestId('tsn-qbv-reveal')).toHaveAttribute('data-guard', '12304');

  await expect(page.getByTestId('tsn-row-priority')).toHaveAttribute('data-worst', '12976');
  await page.getByTestId('tsn-hops').fill('5');
  await expect(page.getByTestId('tsn-row-priority')).toHaveAttribute('data-worst', '64880');
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-worst', '3360');
  await expect(page.getByTestId('tsn-row-qbv-preempt')).toHaveAttribute(
    'data-guard-share',
    '0.004704',
  );
  await page.getByTestId('tsn-rate-100').click();
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-guard-share', '0.49216');
});

test('TC-2659, TC-2745, TC-2819: after the reveals and an estimate, three switches at 1 Gb/s reach the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tsn');
  await page.getByTestId('tsn-guess-blocked').click();
  await page.getByTestId('tsn-reveal-button').click();
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('tsn-qbv-guess-window').click();
  await page.getByTestId('tsn-qbv-reveal-button').click();
  const first = page.getByTestId('challenge-priority-hops');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-priority-hops-hint')).toHaveCount(0);
  await page.getByTestId('challenge-priority-hops-hint-button').click();
  await expect(page.getByTestId('challenge-priority-hops-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-priority-hops-estimate-question')).toHaveText(
    'まず予想：1 Gb/s で厳密優先制御だけのとき、最悪値が 50 µs 未満に収まるのはスイッチ何台まで？',
  );
  await page.getByTestId('challenge-priority-hops-estimate-input').fill('8');
  await page.getByTestId('challenge-priority-hops-estimate-set').click();
  await page.getByTestId('tsn-hops').fill('3');
  await expect(page.getByTestId('tsn-row-priority')).toHaveAttribute('data-worst', '38928');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-priority-hops-why')).toBeVisible();
  await expect(page.getByTestId('challenge-priority-hops-estimate-result')).toBeVisible();
  // 8 is above 3: the explanation is the one for a high estimate (only the own time counted).
  await expect(page.getByTestId('challenge-priority-hops-estimate-result')).toContainText('74 台');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2792, TC-2811: turning the guard band off makes the control frame miss its window, the schedule shows the overrun, and restoring it brings the table back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tsn');
  await page.getByTestId('tsn-guess-blocked').click();
  await page.getByTestId('tsn-reveal-button').click();
  await page.getByTestId('tsn-qbv-guess-own').click();
  await page.getByTestId('tsn-qbv-reveal-button').click();
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-worst', '672');
  await expect(page.getByTestId('tsn-cycle-diagram')).toHaveAttribute('data-guard-band', 'true');
  await expect(page.getByTestId('tsn-gcl').locator('tbody tr')).toHaveCount(3);

  await expect(page.getByTestId('rulebreak-tsn-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-tsn-guess-overrun').click();
  await page.getByTestId('rulebreak-tsn-toggle').click();
  await expect(page.getByTestId('rulebreak-tsn-result')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('rulebreak-tsn-with')).toContainText('0.672 µs');
  await expect(page.getByTestId('rulebreak-tsn-without')).toContainText('250.672 µs');
  await expect(page.getByTestId('rulebreak-tsn-protects')).toContainText('12.304 µs');
  // The schedule the port runs: no guard band, and the frame that runs into the window.
  await expect(page.getByTestId('tsn-schedule-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('tsn-cycle-diagram')).toHaveAttribute('data-guard-band', 'false');
  await expect(page.getByTestId('tsn-cycle-diagram')).toHaveAttribute('data-overrun', '12304');
  await expect(page.getByTestId('tsn-overrun-bar')).toBeVisible();
  await expect(page.getByTestId('tsn-gcl').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('tsn-gcl')).not.toContainText('ガードバンド');
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-worst', 'none');
  await expect(page.getByTestId('tsn-row-qbv')).toContainText('上限なし');
  await expect(page.getByTestId('tsn-row-priority')).toHaveAttribute('data-worst', '12976');
  // The comparison's controls are locked while the rule is off.
  await expect(page.getByTestId('tsn-compare-rule-off')).toBeVisible();
  await expect(page.getByTestId('tsn-hops')).toBeDisabled();
  await expect(page.getByTestId('tsn-rate-100')).toBeDisabled();
  await page.getByTestId('rulebreak-tsn-show').click();
  await expect(page.getByTestId('tsn-schedule')).toBeInViewport();

  await page.getByTestId('rulebreak-tsn-toggle').click();
  await expect(page.getByTestId('rulebreak-tsn-result')).toHaveCount(0);
  await expect(page.getByTestId('tsn-schedule-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('tsn-cycle-diagram')).toHaveAttribute('data-guard-band', 'true');
  await expect(page.getByTestId('tsn-gcl').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('tsn-hops')).toBeEnabled();
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-worst', '672');
  await expect(page.getByTestId('tsn-row-qbv')).toHaveAttribute('data-guard-share', '0.049216');
});
