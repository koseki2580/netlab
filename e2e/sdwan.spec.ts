import { expect, test } from './fixtures/harness';

/** REQ-376 — SD-WAN: predict where voice goes in the rush, then read each link's fit (TC-1823). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1823, TC-3627: a wrong prediction is marked, and in the rush voice uses LTE and video MPLS', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/sd-wan');
  await expect(page.getByTestId('sdwan-policies')).toContainText('音声通話');
  await expect(page.getByTestId('sdwan-reveal-button')).toBeDisabled();
  // TC-3627: the 18:00 measurements to answer from, with no verdict on any link.
  const measured = page.getByTestId('sdwan-rush-measured');
  await expect(measured).toContainText('70 ms / 15 ms / 1 %');
  await expect(measured).not.toContainText('条件');
  await expect(page.getByTestId('sdwan-periods')).toHaveCount(0);
  await page.getByTestId('sdwan-guess-mpls').click();
  await expect(page.getByTestId('sdwan-reveal-button')).toBeDisabled();
  await page.getByTestId('sdwan-guess-video-mpls').click();
  await page.getByTestId('sdwan-reveal-button').click();
  await expect(page.getByTestId('sdwan-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('sdwan-reveal')).toContainText('LTE');
  await expect(page.getByTestId('sdwan-period-1')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('sdwan-cell-lte-voice')).toHaveAttribute('data-chosen', 'true');
  await expect(page.getByTestId('sdwan-cell-mpls-video')).toHaveAttribute('data-chosen', 'true');
  await expect(page.getByTestId('sdwan-cell-internet-backup')).toHaveAttribute(
    'data-chosen',
    'true',
  );
  await expect(page.getByTestId('sdwan-cell-internet-voice')).toHaveAttribute(
    'title',
    'jitter 40 > 30 ms, loss 3 > 1 %',
  );
  // Before the rush every kind of traffic rides the cheap internet line.
  await page.getByTestId('sdwan-period-0').click();
  for (const policy of ['voice', 'video', 'backup']) {
    await expect(page.getByTestId(`sdwan-cell-internet-${policy}`)).toHaveAttribute(
      'data-chosen',
      'true',
    );
  }
  // Late at night the internet line is good again, and voice moves back.
  await page.getByTestId('sdwan-period-3').click();
  await expect(page.getByTestId('sdwan-cell-internet-voice')).toHaveAttribute(
    'data-chosen',
    'true',
  );
});

test('TC-2677: after the reveal, a 1 % loss limit moves video to LTE in the rush and reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/sd-wan');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('sdwan-guess-lte').click();
  await page.getByTestId('sdwan-guess-video-mpls').click();
  await page.getByTestId('sdwan-reveal-button').click();
  const first = page.getByTestId('challenge-rush-off-mpls');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-rush-off-mpls-hint')).toHaveCount(0);
  await page.getByTestId('challenge-rush-off-mpls-hint-button').click();
  await expect(page.getByTestId('challenge-rush-off-mpls-hint')).toBeVisible();
  // TC-2836: the estimate names the number it wants.
  await expect(page.getByTestId('challenge-rush-off-mpls-estimate-question')).toHaveText(
    'まず予想：18:00 の混雑時にビデオ会議を MPLS から移すには、損失の上限を何 % まで上げればよい？',
  );
  await page.getByTestId('challenge-rush-off-mpls-estimate-input').fill('3');
  await page.getByTestId('challenge-rush-off-mpls-estimate-set').click();
  await page.getByTestId('sdwan-video-loss').fill('1');
  await expect(page.getByTestId('sdwan-cell-lte-video')).toHaveAttribute('data-chosen', 'true');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-rush-off-mpls-why')).toBeVisible();
  await expect(page.getByTestId('challenge-rush-off-mpls-estimate-result')).toBeVisible();
  // 3 % is above the model's 1 %: the high-side cause.
  await expect(page.getByTestId('challenge-rush-off-mpls-estimate-result')).toContainText(
    '1 % で足ります',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2935: without the SLA check, voice and video ride the busy internet line in the rush; restoring brings back the learner’s time and limit', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/sd-wan');
  await page.getByTestId('sdwan-guess-lte').click();
  await page.getByTestId('sdwan-guess-video-mpls').click();
  await page.getByTestId('sdwan-reveal-button').click();
  // The learner's own settings, which come back after the rule is restored.
  await page.getByTestId('sdwan-period-3').click();
  await page.getByTestId('sdwan-video-loss').fill('1');
  const id = 'rulebreak-sdwan-sla-check';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-none`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('音声通話 → LTE（モバイル）');
  await expect(page.getByTestId(`${id}-without`)).toContainText('3 つのうち 2 つ');
  await expect(page.getByTestId(`${id}-without`)).toContainText('揺らぎ 40 ms が上限 30 ms を超過');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('4 つの時点のうち 3 つ');
  // The table the rule changes: 18:00, everything on the internet line, voice and video out of their limits.
  await expect(page.getByTestId('sdwan-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('sdwan-period-1')).toHaveAttribute('aria-selected', 'true');
  for (const policy of ['voice', 'video', 'backup'])
    await expect(page.getByTestId(`sdwan-cell-internet-${policy}`)).toHaveAttribute(
      'data-chosen',
      'true',
    );
  await expect(page.getByTestId('sdwan-cell-internet-voice')).toHaveAttribute(
    'data-meets',
    'false',
  );
  await expect(page.getByTestId('sdwan-cell-internet-video')).toContainText('条件外');
  await expect(page.getByTestId('sdwan-cell-internet-backup')).toHaveAttribute(
    'data-meets',
    'true',
  );
  await expect(page.getByTestId('sdwan-video-loss')).toBeDisabled();
  await expect(page.getByTestId('sdwan-period-3')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('sdwan-periods')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('sdwan-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('sdwan-period-3')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('sdwan-video-loss-value')).toHaveText('1 %');
  await expect(page.getByTestId('sdwan-video-loss')).toBeEnabled();
});
