import { expect, test } from './fixtures/harness';

/** REQ-435 — lossless data-centre Ethernet: predict PFC's effect, compare three switches, size the headroom (TC-2467, TC-2468). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2467: plain Ethernet drops 257 frames, PFC none but V is held back, ECN keeps PFC quiet', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await expect(page.getByTestId('ll-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('ll-results')).toHaveCount(0);
  await page.getByTestId('ll-guess-unaffected').click();
  await page.getByTestId('ll-reveal-button').click();
  await expect(page.getByTestId('ll-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ll-row-plain')).toHaveAttribute('data-drops', '257');
  const pfc = page.getByTestId('ll-row-pfc');
  await expect(pfc).toHaveAttribute('data-drops', '0');
  await expect(pfc).toHaveAttribute('data-innocent', '175');
  const ecn = page.getByTestId('ll-row-pfc-ecn');
  await expect(ecn).toHaveAttribute('data-pauses', '1');
  await expect(ecn).toHaveAttribute('data-marks', '320');
  await page.getByTestId('ll-show-pfc-ecn').click();
  await expect(page.getByTestId('ll-chart')).toHaveAttribute('data-mode', 'pfc-ecn');
});

test('TC-2468: too little headroom for the cable drops frames even with PFC', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await page.getByTestId('ll-guess-slowed').click();
  await page.getByTestId('ll-reveal-button').click();
  await expect(page.getByTestId('ll-reveal')).toHaveAttribute('data-right', 'true');
  const tuned = page.getByTestId('ll-tuned');
  await expect(tuned).toHaveAttribute('data-needed', '10');
  await expect(tuned).toHaveAttribute('data-drops', '0');
  await page.getByTestId('ll-headroom').fill('6');
  await expect(tuned).toHaveAttribute('data-drops', '7');
  await page.getByTestId('ll-headroom').fill('10');
  await page.getByTestId('ll-cable').fill('192');
  await expect(tuned).toHaveAttribute('data-needed', '18');
  await expect(tuned).toHaveAttribute('data-drops', '63');
});

test('TC-2633, TC-2722, TC-2819: after the reveal and an estimate, the smallest headroom that loses nothing at 192 m reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('ll-guess-slowed').click();
  await page.getByTestId('ll-reveal-button').click();
  const first = page.getByTestId('challenge-smallest-headroom');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-smallest-headroom-hint')).toHaveCount(0);
  await page.getByTestId('challenge-smallest-headroom-hint-button').click();
  await expect(page.getByTestId('challenge-smallest-headroom-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-smallest-headroom-estimate-question')).toHaveText(
    'まず予想：192 m のケーブルで、フレームを 1 つも失わない最小のポートごとのヘッドルームは何フレーム？',
  );
  await expect(page.getByTestId('challenge-kindest-to-v-estimate-question')).toHaveText(
    'まず予想：ポートごとのヘッドルームは何フレーム？',
  );
  await page.getByTestId('challenge-smallest-headroom-estimate-input').fill('18');
  await page.getByTestId('challenge-smallest-headroom-estimate-set').click();
  await page.getByTestId('ll-cable').fill('192');
  await page.getByTestId('ll-headroom').fill('12');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ll-headroom').fill('13');
  await expect(page.getByTestId('ll-tuned')).toHaveAttribute('data-drops', '0');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-smallest-headroom-why')).toBeVisible();
  await expect(page.getByTestId('challenge-smallest-headroom-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2707: next to the sliders, the XOFF level, V’s sends and the drops follow the headroom', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await page.getByTestId('ll-guess-slowed').click();
  await page.getByTestId('ll-reveal-button').click();
  const readout = page.getByTestId('ll-tuned-readout');
  await expect(readout).toContainText('XOFF 水位 80/160');
  await expect(readout).toContainText('ドロップ 0');
  await page.getByTestId('ll-headroom').fill('7');
  await expect(readout).toContainText('XOFF 水位 104/160');
  await expect(readout).toContainText('V が送れた回数 188/350');
});

test('TC-2786, TC-2814: PFC with no headroom drops 223 of 512 frames, close to plain Ethernet’s 257, and restoring the rule brings back the headroom', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await page.getByTestId('ll-guess-slowed').click();
  await page.getByTestId('ll-reveal-button').click();
  await expect(page.getByTestId('ll-tuned')).toHaveAttribute('data-drops', '0');
  // 「ドロップ 0」 never breaks across lines on a phone.
  await expect(page.getByTestId('ll-tuned-readout-2')).toHaveText('ドロップ 0');
  await expect(page.getByTestId('ll-tuned-readout-2')).toHaveCSS('white-space', 'nowrap');

  const toggle = page.getByTestId('rulebreak-lossless-dc-toggle');
  await expect(toggle).toBeDisabled();
  await page.getByTestId('rulebreak-lossless-dc-guess-nothing').click();
  await toggle.click();
  await expect(page.getByTestId('rulebreak-lossless-dc-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-lossless-dc-with')).toContainText('512');
  await expect(page.getByTestId('rulebreak-lossless-dc-without')).toContainText('223');
  await expect(page.getByTestId('rulebreak-lossless-dc-protects')).toContainText('96 m');
  await expect(page.getByTestId('ll-tuned')).toHaveAttribute('data-drops', '223');
  // The PFC row and the chart re-run with no headroom, labelled; the controls are locked.
  await expect(page.getByTestId('ll-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('ll-row-pfc')).toHaveAttribute('data-drops', '223');
  await expect(page.getByTestId('ll-row-pfc')).toContainText('ヘッドルーム 0・規則なし');
  await expect(page.getByTestId('ll-chart')).toHaveAttribute('data-mode', 'pfc');
  await expect(page.getByTestId('ll-chart')).toHaveAttribute('data-xoff', '160');
  await expect(page.getByTestId('ll-chart')).toHaveAttribute('data-drops', '223');
  await expect(page.getByTestId('ll-show-plain')).toBeDisabled();
  await expect(page.getByTestId('ll-headroom')).toBeDisabled();
  await expect(page.getByTestId('ll-cable')).toBeDisabled();
  await page.getByTestId('rulebreak-lossless-dc-show').click();
  await expect(page.getByTestId('ll-results')).toBeInViewport();

  await toggle.click();
  await expect(page.getByTestId('rulebreak-lossless-dc-result')).toHaveCount(0);
  await expect(page.getByTestId('ll-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('ll-row-pfc')).toHaveAttribute('data-drops', '0');
  await expect(page.getByTestId('ll-chart')).toHaveAttribute('data-xoff', '80');
  await expect(page.getByTestId('ll-tuned')).toHaveAttribute('data-drops', '0');
  await expect(page.getByTestId('ll-headroom')).toHaveValue('10');
  await expect(page.getByTestId('ll-headroom')).toBeEnabled();
});

test('TC-3750: the results explain 515 against 621 from the idle frame times the model counts', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/lossless-dc');
  await expect(page.getByTestId('ll-finish-why')).toHaveCount(0);
  await page.getByTestId('ll-guess-unaffected').click();
  await page.getByTestId('ll-reveal-button').click();
  const why = page.getByTestId('ll-finish-why');
  await expect(why).toHaveAttribute('data-pfc-finish', '515');
  await expect(why).toHaveAttribute('data-ecn-finish', '621');
  await expect(why).toHaveAttribute('data-ecn-idle', '106');
  await expect(why).toContainText('515 + 106 = 621');
});
