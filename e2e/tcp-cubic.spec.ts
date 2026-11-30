import { expect, test } from './fixtures/harness';

/** REQ-436 — CUBIC and RACK-TLP: predict Reno's recovery and a tail-loss repair, compare, change the path (TC-2478). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2478: Reno needs about 69 min where CUBIC needs 39.7 s, and TLP resends a lost tail at 150 ms instead of 1,050 ms', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tcp-cubic');

  await expect(page.getByTestId('cubic-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('cubic-results')).toHaveCount(0);
  await page.getByTestId('cubic-guess-minute').click();
  await page.getByTestId('cubic-reveal-button').click();
  await expect(page.getByTestId('cubic-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('cubic-row-reno')).toHaveAttribute('data-ms', '4166650');
  await expect(page.getByTestId('cubic-row-cubic')).toHaveAttribute('data-ms', '39685');
  await page.getByTestId('cubic-rtt').fill('200');
  await expect(page.getByTestId('cubic-row-reno')).toHaveAttribute('data-ms', '16666700');

  await expect(page.getByTestId('tlp-reveal-button')).toBeDisabled();
  await page.getByTestId('tlp-guess-never').click();
  await page.getByTestId('tlp-reveal-button').click();
  await expect(page.getByTestId('tlp-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('tlp-row-tlp')).toHaveAttribute('data-first', '150');
  await expect(page.getByTestId('tlp-row-rto')).toHaveAttribute('data-first', '1050');
  await page.getByTestId('tlp-lost').fill('1');
  await expect(page.getByTestId('tlp-row-tlp')).toHaveAttribute('data-first', '350');
});

test('TC-2641: a challenge is reached by choosing a small, short path where Reno is back first', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tcp-cubic');
  await page.getByTestId('cubic-guess-hour').click();
  await page.getByTestId('cubic-reveal-button').click();
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('tlp-guess-few-rtts').click();
  await page.getByTestId('tlp-reveal-button').click();

  const first = page.getByTestId('challenge-reno-first');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-reno-first-hint')).toHaveCount(0);
  await page.getByTestId('challenge-reno-first-hint-button').click();
  await expect(page.getByTestId('challenge-reno-first-hint')).toBeVisible();

  await page.getByTestId('cubic-speed-100000000').click();
  await page.getByTestId('cubic-rtt').fill('30');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-reno-first-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2706, TC-2735, TC-2820: the readouts next to the sliders show the recovery times and timers the challenges check, after an estimate', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tcp-cubic');
  await page.getByTestId('cubic-guess-hour').click();
  await page.getByTestId('cubic-reveal-button').click();
  await page.getByTestId('tlp-guess-few-rtts').click();
  await page.getByTestId('tlp-reveal-button').click();

  await expect(page.getByTestId('challenge-reno-minute-estimate-question')).toContainText(
    '最も長い往復時間は何 ms？（スライダーは 5〜200 ms）',
  );
  await page.getByTestId('challenge-reno-minute-estimate-input').fill('12');
  await page.getByTestId('challenge-reno-minute-estimate-set').click();
  await page.getByTestId('cubic-rtt').fill('12');
  await expect(page.getByTestId('cubic-rtt-readout')).toContainText('Reno 60.0 秒');
  await expect(page.getByTestId('challenge-reno-minute')).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('cubic-rtt').fill('11');
  await expect(page.getByTestId('cubic-rtt-readout')).toContainText('Reno 50.4 秒');
  await expect(page.getByTestId('challenge-reno-minute')).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-reno-minute-estimate-result')).toBeVisible();

  await page.getByTestId('tlp-srtt').fill('400');
  await page.getByTestId('tlp-lost').fill('1');
  await expect(page.getByTestId('tlp-timers-readout')).toContainText('PTO 1000 ms・RTO 1000 ms');
  await expect(page.getByTestId('challenge-no-head-start')).toHaveAttribute('data-reached', 'true');
});

test('TC-2784, TC-2821: turning off the Reno-friendly region after a wrong prediction shows CUBIC back after 4.0 s on a 100 Mb/s, 10 ms path beside CUBIC with the rule on, locks the path, and restoring it brings back the path', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tcp-cubic');
  await page.getByTestId('cubic-guess-hour').click();
  await page.getByTestId('cubic-reveal-button').click();
  await expect(page.getByTestId('cubic-row-cubic')).toHaveAttribute('data-ms', '39685');

  const toggle = page.getByTestId('rulebreak-tcp-cubic-toggle');
  await expect(toggle).toBeDisabled();
  await page.getByTestId('rulebreak-tcp-cubic-guess-same').click();
  await toggle.click();
  await expect(page.getByTestId('rulebreak-tcp-cubic-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-tcp-cubic-with')).toContainText('470 ms');
  await expect(page.getByTestId('rulebreak-tcp-cubic-without')).toContainText('4.0 秒');
  await expect(page.getByTestId('rulebreak-tcp-cubic-without')).toContainText('415 ms');
  await expect(page.getByTestId('rulebreak-tcp-cubic-protects')).toBeVisible();
  await expect(page.getByTestId('cubic-row-cubic')).toHaveAttribute('data-ms', '3963');
  // The same path with the rule on, in the table and dashed on the chart, labelled as rule-off.
  await expect(page.getByTestId('cubic-row-cubic-rule')).toHaveAttribute('data-ms', '470');
  await expect(page.getByTestId('cubic-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('cubic-chart')).toHaveAttribute('data-rule', 'off');
  await expect(page.getByTestId('cubic-chart-with-rule')).toHaveCount(1);
  await expect(page.getByTestId('cubic-chart')).toBeInViewport();
  await expect(page.getByTestId('rulebreak-tcp-cubic-show')).toBeVisible();
  // The path is held while the rule is off.
  await expect(page.getByTestId('cubic-rtt')).toBeDisabled();
  await expect(page.getByTestId('cubic-speed-10000000000')).toBeDisabled();

  await toggle.click();
  await expect(page.getByTestId('rulebreak-tcp-cubic-result')).toHaveCount(0);
  await expect(page.getByTestId('cubic-row-cubic')).toHaveAttribute('data-ms', '39685');
  await expect(page.getByTestId('cubic-row-cubic-rule')).toHaveCount(0);
  await expect(page.getByTestId('cubic-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('cubic-chart')).toHaveAttribute('data-rule', 'on');
  await expect(page.getByTestId('cubic-rtt')).toBeEnabled();
});
