import { expect, test } from './fixtures/harness';

/** REQ-388 — QoS queuing: policing vs shaping, then FIFO vs LLQ on a congested link (TC-1926, TC-1927). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1926: the policer drops 380 packets and delays none; the shaper drops none and holds up to 180.8 ms', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await expect(page.getByTestId('qq-condition-button')).toBeDisabled();
  await page.getByTestId('qq-guess-shaper-drops').click();
  await page.getByTestId('qq-condition-button').click();
  await expect(page.getByTestId('qq-condition-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('qq-police-delivered')).toHaveText('245 / 625');
  await expect(page.getByTestId('qq-police-dropped')).toHaveText('380');
  await expect(page.getByTestId('qq-police-delay')).toHaveText('0.0 ms');
  await expect(page.getByTestId('qq-shape-delivered')).toHaveText('625 / 625');
  await expect(page.getByTestId('qq-shape-dropped')).toHaveText('0');
  await expect(page.getByTestId('qq-shape-delay')).toHaveText('181 ms');
  await expect(page.getByTestId('qq-shape-queue')).toHaveText('114 KB');
  await expect(page.getByTestId('qq-shape-rate')).toHaveText('3.75 Mbit/s');
  await page.getByTestId('qq-view-shape').click();
  await expect(page.getByTestId('qq-view-shape')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('qq-condition-chart')).toBeVisible();
});

test('TC-1927: voice waits 121 ms in FIFO, 1.3 ms with LLQ; the priority policer keeps bulk at 8 Mbit/s', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await expect(page.getByTestId('qq-delay-button')).toBeDisabled();
  await page.getByTestId('qq-delay-120').click();
  await page.getByTestId('qq-delay-button').click();
  await expect(page.getByTestId('qq-delay-reveal')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('qq-voice-delay')).toHaveText('121 ms');
  await expect(page.getByTestId('qq-voice-loss')).toHaveText('3 %');
  await page.getByTestId('qq-sched-llq').click();
  await expect(page.getByTestId('qq-voice-delay')).toHaveText('1.3 ms');
  await expect(page.getByTestId('qq-voice-loss')).toHaveText('0 %');
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('9.0 Mbit/s');
  await page.getByTestId('qq-rogue').check();
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('8.0 Mbit/s');
  await expect(page.getByTestId('qq-rogue-rate')).toHaveText('1.1 Mbit/s');
  await page.getByTestId('qq-sched-priority-unpoliced').click();
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('1.0 Mbit/s');
  await expect(page.getByTestId('qq-voice-loss')).toHaveText('0 %');
});

test('TC-2675, TC-2738: after the reveal and an estimate, a 1010 kbit bucket reaches the first challenge — the policer drops nothing', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('qq-guess-policer-drops').click();
  await page.getByTestId('qq-condition-button').click();
  const first = page.getByTestId('challenge-policer-no-drop');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-policer-no-drop-hint')).toHaveCount(0);
  await page.getByTestId('challenge-policer-no-drop-hint-button').click();
  await expect(page.getByTestId('challenge-policer-no-drop-hint')).toBeVisible();
  // TC-2832: the estimate names the number it wants.
  await expect(page.getByTestId('challenge-policer-no-drop-estimate-question')).toHaveText(
    'まず予想：ポリサーが 1 パケットも捨てない、いちばん小さいバケットの深さ（Bc）は何 kbit？',
  );
  await page.getByTestId('challenge-policer-no-drop-estimate-input').fill('1000');
  await page.getByTestId('challenge-policer-no-drop-estimate-set').click();
  await page.getByTestId('qq-depth').fill('1010');
  await expect(page.getByTestId('qq-police-dropped')).toHaveText('0');
  await expect(page.getByTestId('qq-depth-readout')).toContainText('ポリサーが捨てた 0 個');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-policer-no-drop-why')).toBeVisible();
  await expect(page.getByTestId('challenge-policer-no-drop-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2793: without the priority policer the mis-marked backup starves bulk, and restoring it brings bulk back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await page.getByTestId('qq-delay-120').click();
  await page.getByTestId('qq-delay-button').click();
  // The learner's own settings: LLQ, with the backup marked EF.
  await page.getByTestId('qq-sched-llq').click();
  await page.getByTestId('qq-rogue').check();
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('8.0 Mbit/s');

  await expect(page.getByTestId('rulebreak-qos-queuing-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-qos-queuing-guess-same').click();
  await page.getByTestId('rulebreak-qos-queuing-toggle').click();
  await expect(page.getByTestId('rulebreak-qos-queuing-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-qos-queuing-with')).toContainText('7.99 Mbit/s');
  await expect(page.getByTestId('rulebreak-qos-queuing-without')).toContainText('1.04 Mbit/s');
  await expect(page.getByTestId('rulebreak-qos-queuing-protects')).toContainText('1.04 Mbit/s');
  await expect(page.getByTestId('qq-sched-llq')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('qq-rogue')).toBeChecked();
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('1.0 Mbit/s');

  await page.getByTestId('rulebreak-qos-queuing-toggle').click();
  await expect(page.getByTestId('rulebreak-qos-queuing-result')).toHaveCount(0);
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('8.0 Mbit/s');
  await expect(page.getByTestId('qq-rogue-rate')).toHaveText('1.1 Mbit/s');
});

test('TC-2831: while the priority policer is off the link view is marked “rule off” and the scheduler is locked; restoring brings back FIFO', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await page.getByTestId('qq-delay-120').click();
  await page.getByTestId('qq-delay-button').click();
  await expect(page.getByTestId('qq-sched-fifo')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('qq-rule-off')).toHaveCount(0);

  await page.getByTestId('rulebreak-qos-queuing-guess-bulk-starved').click();
  await page.getByTestId('rulebreak-qos-queuing-toggle').click();
  await expect(page.getByTestId('qq-rule-off')).toBeVisible();
  await expect(page.getByTestId('qq-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('qq-sched-llq')).toHaveAttribute('aria-pressed', 'true');
  for (const id of ['fifo', 'llq', 'priority-unpoliced']) {
    await expect(page.getByTestId(`qq-sched-${id}`)).toBeDisabled();
  }
  await expect(page.getByTestId('qq-rogue')).toBeDisabled();
  await expect(page.getByTestId('qq-bulk-rate')).toHaveText('1.0 Mbit/s');
  await page.getByTestId('rulebreak-qos-queuing-show').click();
  await expect(page.getByTestId('qq-link-view')).toBeInViewport();
  await expect(page.getByTestId('rulebreak-qos-queuing-toggle')).toHaveText('規則を元に戻す');

  await page.getByTestId('rulebreak-qos-queuing-toggle').click();
  await expect(page.getByTestId('qq-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('qq-sched-fifo')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('qq-sched-fifo')).toBeEnabled();
  await expect(page.getByTestId('qq-rogue')).not.toBeChecked();
});
