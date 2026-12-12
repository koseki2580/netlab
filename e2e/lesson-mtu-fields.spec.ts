import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

const S = SEL.mtuFields;

test.use({ viewportPreset: 'desktop' });

/**
 * TC-3482 — the MTU lesson asks how many fragments and where fragment 2
 * starts before the ping, answers once it has arrived, and the Hop Inspector
 * shows the fragment's own IPv4 header fields (REQ-617, REQ-618).
 */
test('TC-3482: predict the fragments, then read fragment 2 in the Hop Inspector', async ({
  page,
  demoPage,
}, testInfo) => {
  await demoPage.goto('/networking/mtu-fragmentation');

  // Nothing says how many fragments before the learner has sent one.
  await expect(page.getByTestId(S.brief)).not.toContainText('three');
  await expect(page.getByTestId(S.brief)).not.toContainText(/\s\d+ (IPv4 )?fragments/);
  await expect(page.getByTestId(S.predict)).toContainText('How many fragments');
  await expect(page.getByTestId(S.result)).toHaveCount(0);

  await page.getByTestId(S.count(3)).click();
  await page.getByTestId(S.offset(584)).click();
  await page.getByTestId(S.ping).click();

  const result = page.getByTestId(S.result);
  await expect(result).toHaveAttribute('data-right-count', 'true', { timeout: 20_000 });
  await expect(result).toHaveAttribute('data-right-offset', 'true');
  await expect(result).toContainText('3 fragments');
  await expect(result).toContainText('byte 584');
  await expect(result).toContainText('offset 73');

  await page.getByTestId(S.row).filter({ hasText: 'fragment 2/3' }).click();
  const inspector = page.getByTestId(S.inspector);
  await expect(inspector).toContainText('Fragment Offset');
  await expect(inspector).toContainText('73 (× 8 = byte 584)');
  await expect(inspector).toContainText('MF=1 (more fragments follow)');
  await expect(inspector).toContainText('604 bytes (20 header + 584 data)');
  await expect(inspector).toContainText('Identification');

  await page.screenshot({ path: testInfo.outputPath('mtu-fields.png'), fullPage: true });
});

/** TC-3483 — a row chosen while the ping plays stays in the Hop Inspector (REQ-618). */
test('TC-3483: a row chosen during playback stays chosen', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/mtu-fragmentation');
  await page.getByTestId(S.ping).click();

  const first = page.getByTestId(S.row).filter({ hasText: 'fragment 1/3' });
  const inspector = page.getByTestId(S.inspector);
  // Chosen while the ping is still playing: the last row is not reached yet.
  await expect(page.getByTestId(S.row).last()).not.toHaveAttribute('aria-selected', 'true');
  await first.click();
  await expect(inspector).toContainText('Step 7 / 17');
  await expect(inspector).toContainText('MF=1 (more fragments follow)');
  // Playback steps every 350 ms; checked at two moments that the cursor would
  // have moved through, the inspector has not moved on.
  for (const wait of [600, 2400]) {
    // eslint-disable-next-line netlab/no-fixed-waits-in-e2e -- the wait is the point: time passing must not move the inspector.
    await page.waitForTimeout(wait);
    await expect(inspector).toContainText('Step 7 / 17', { timeout: 100 });
  }
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3482: the question and answer in Japanese', async ({ page, demoPage }, testInfo) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    await expect(page.getByTestId(S.brief)).not.toContainText('3 つ');
    await expect(page.getByTestId(S.predict)).toContainText('断片はいくつ');
    await page.getByTestId(S.count(2)).click();
    await page.getByTestId(S.offset(604)).click();
    await page.getByTestId(S.ping).click();
    const result = page.getByTestId(S.result);
    await expect(result).toHaveAttribute('data-right-count', 'false', { timeout: 20_000 });
    await expect(result).toContainText('断片は 3 個');
    await expect(result).toContainText('584 バイト目');
    await page.getByTestId(S.row).filter({ hasText: 'fragment 2/3' }).click();
    await expect(page.getByTestId(S.inspector)).toContainText('73（× 8 = 584 バイト目から）');
    await page.screenshot({ path: testInfo.outputPath('mtu-fields-ja.png'), fullPage: true });
  });
});
