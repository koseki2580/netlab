import { expect, test } from './fixtures/harness';

/**
 * TC-290 — the Per-Link QoS lesson says what its numbers mean.
 *
 * The page had only field labels: a learner had to infer the 1500-byte packet
 * from "12 ms at 1 Mbps", and could change a field without knowing it does
 * nothing until it is applied.
 */
const QOS = {
  brief: 'lesson-brief',
  burst: 'link-qos-burst',
  breakdown: 'link-qos-burst-breakdown',
  bandwidth: 'link-qos-bandwidth',
  loss: 'link-qos-loss',
  apply: 'link-qos-apply',
} as const;

test('the link QoS brief gives the formula the readings follow', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/link-qos');
  await page.getByTestId('link-qos-guess-32').click();

  const brief = page.getByTestId(QOS.brief);
  await expect(brief).toContainText('the time to send its bits onto the wire (serialisation)');
  await expect(brief).toContainText('Sending time = packet size × 8 ÷ bandwidth');
  // Nothing states the time before the learner has predicted it (REQ-660).
  await expect(page.getByTestId('link-qos-worked')).toHaveCount(0);
  await expect(page.getByTestId('link-qos-burst-breakdown')).toHaveCount(0);

  // The readings are the ones the formula gives: 12,000 bits at 1 Mbps, then
  // at 400 kbps once the new bandwidth has been applied.
  await page.getByTestId(QOS.burst).click();
  await expect(page.getByTestId(QOS.breakdown)).toHaveText(
    'sending 12 ms + propagation 20 ms = 32 ms',
  );
  const worked = page.getByTestId('link-qos-worked');
  await expect(worked).toContainText('12,000 bits ÷ 1,000,000 bps = 12 ms');
  await expect(worked).toContainText('only after you press “Apply to the link”');
  await expect(worked).toContainText('IP packet only');
  await expect(page.getByTestId('link-qos-weight-note')).toContainText(
    'A packet with no competition is not slowed by a low weight',
  );
  await page.getByTestId(QOS.loss).fill('0');
  await page.getByTestId(QOS.bandwidth).fill('400000');
  await page.getByTestId(QOS.apply).click();
  await page.getByTestId(QOS.burst).click();
  await expect(page.getByTestId(QOS.breakdown)).toHaveText(
    'sending 30 ms + propagation 20 ms = 50 ms',
  );
});

test.describe(() => {
  test.use({ appLocale: 'ja' });

  test('the link QoS brief is in Japanese for a Japanese learner', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/link-qos');
    await page.getByTestId('link-qos-guess-32').click();

    const brief = page.getByTestId(QOS.brief);
    await expect(brief).toContainText('送り出し時間 ＝ パケットサイズ × 8 ÷ 帯域');
    await page.getByTestId(QOS.burst).click();
    const worked = page.getByTestId('link-qos-worked');
    await expect(worked).toContainText('12,000 ビット ÷ 1,000,000 bps ＝ 12 ms');
    await expect(worked).toContainText('「リンクに適用」を押して初めて');
    await expect(worked).toContainText('IP パケットだけ');
    await expect(page.getByTestId('link-qos-weight-note')).toContainText(
      '重みが小さくても遅くなりません',
    );
  });
});
