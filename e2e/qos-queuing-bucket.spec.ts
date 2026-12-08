import { expect, test } from './fixtures/harness';

/** REQ-533, REQ-534 — the policer/shaper prediction is not answered above it; the chart has a legend and the bucket's level. */
test.use({ viewportPreset: 'desktop' });

test('TC-3297: the intro does not say which drops; after the run the legend, bucket chart and note explain the 14.4 Mbit/s start', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qos-queuing');
  await expect(page.getByTestId('qq-terms')).toContainText('Token bucket');
  await expect(page.getByTestId('qq-terms')).not.toContainText('policer drops');
  await expect(page.getByTestId('qq-condition')).not.toContainText('shaper holds');

  await page.getByTestId('qq-guess-shaper-drops').click();
  await page.getByTestId('qq-condition-button').click();
  await expect(page.getByTestId('qq-condition-reveal')).toContainText(
    'A policer drops a packet that finds too few tokens; a shaper holds it in a queue',
  );
  const legend = page.getByTestId('qq-condition-legend');
  await expect(legend).toContainText('Offered (dashed)');
  await expect(legend).toContainText('Policer output');
  await expect(legend).toContainText('Tokens in the bucket');
  await expect(page.getByTestId('qq-bucket-chart')).toBeVisible();
  await expect(page.getByTestId('qq-bucket-note')).toContainText(
    'starts full at 100 kbit, so the first 10 ms of a burst pass at 14.4 Mbit/s',
  );
  await page.getByTestId('qq-depth').fill('1010');
  await expect(page.getByTestId('qq-bucket-note')).toContainText('never runs dry');
  await page.getByTestId('qq-depth').fill('100');
  await page.getByTestId('qq-bucket-note').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('qos-bucket.png'), fullPage: false });
});
