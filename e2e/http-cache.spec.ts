import { expect, test } from './fixtures/harness';

/** REQ-412 — HTTP caching: predict no-cache, then follow the browser and CDN over time (TC-2169). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2169: no-cache revalidates to a 304, the CDN answers the image itself, and a deploy reaches only revalidated files', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http-cache');
  await expect(page.getByTestId('cache-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('cache-timeline')).toHaveCount(0);
  await page.getByTestId('cache-guess-download').click();
  await page.getByTestId('cache-reveal-button').click();
  await expect(page.getByTestId('cache-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('cache-reveal')).toHaveAttribute('data-status', '304');

  await expect(page.getByTestId('cache-policy-image')).toHaveAttribute('data-cdn-ttl', '86400');
  await expect(page.getByTestId('cache-policy-image')).toHaveAttribute('data-browser-ttl', '60');
  await expect(page.getByTestId('cache-policy-account')).toHaveAttribute('data-cdn-store', 'false');

  await expect(page.getByTestId('cache-totals')).toHaveAttribute('data-origin-hits', '5');
  await page.getByTestId('cache-time-120').click();
  await expect(page.getByTestId('cache-row-image')).toHaveAttribute('data-cdn', 'hit');
  await expect(page.getByTestId('cache-row-image')).toHaveAttribute('data-origin', 'false');
  await expect(page.getByTestId('cache-row-index')).toHaveAttribute('data-status', '304');
  await expect(page.getByTestId('cache-totals')).toHaveAttribute('data-origin-hits', '3');

  await page.getByTestId('cache-deploy').click();
  await expect(page.getByTestId('cache-row-index')).toHaveAttribute('data-status', '200');
  await expect(page.getByTestId('cache-row-index')).toHaveAttribute('data-version', '2');
  await expect(page.getByTestId('cache-row-style')).toHaveAttribute('data-browser', 'fresh');
  await expect(page.getByTestId('cache-row-style')).toHaveAttribute('data-version', '1');
});

test('TC-2689: after the reveal, deploying and moving the last visit to 60 min reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http-cache');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('cache-guess-revalidate').click();
  await page.getByTestId('cache-reveal-button').click();
  const first = page.getByTestId('challenge-new-style');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-new-style-hint')).toHaveCount(0);
  await page.getByTestId('challenge-new-style-hint-button').click();
  await expect(page.getByTestId('challenge-new-style-hint')).toBeVisible();
  await page.getByTestId('cache-deploy').click();
  await page.getByTestId('cache-last-visit').fill('3600');
  await page.getByTestId('cache-time-last').click();
  await expect(page.getByTestId('cache-row-style')).toHaveAttribute('data-version', '2');
  await expect(first).toHaveAttribute('data-reached', 'true');
  // A copy an hour old is also revalidated by the browser and answered by the CDN,
  // so the same load reaches cdn-304 too: the count counts both.
  await expect(page.getByTestId('challenge-cdn-304')).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
  // If cdn-304 was reached after new-style, new-style's explanation folds and its toggle opens it.
  const why = page.getByTestId('challenge-new-style-why');
  if ((await why.count()) === 0) await page.getByTestId('challenge-new-style-why-toggle').click();
  await expect(why).toBeVisible();
});

test('TC-2795: without validators the check of an unchanged page downloads it whole, and restoring them brings the 304 back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http-cache');
  await page.getByTestId('cache-guess-revalidate').click();
  await page.getByTestId('cache-reveal-button').click();
  await page.getByTestId('cache-time-30').click();
  const index = page.getByTestId('cache-row-index');
  await expect(index).toHaveAttribute('data-status', '304');
  await expect(index).toHaveAttribute('data-bytes', '0');

  await expect(page.getByTestId('rulebreak-http-cache-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-http-cache-guess-stale').click();
  await page.getByTestId('rulebreak-http-cache-toggle').click();
  await expect(page.getByTestId('rulebreak-http-cache-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-http-cache-with')).toContainText('15.00 MB');
  await expect(page.getByTestId('rulebreak-http-cache-without')).toContainText('680 kB');
  await expect(page.getByTestId('rulebreak-http-cache-protects')).toContainText('680 kB');
  // TC-2830: the timeline jumps to the visit that differs most (t = 2 h), marked and with the extra shown.
  await expect(page.getByTestId('cache-time-last')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('cache-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('cache-extra-heading')).toHaveText(
    '検証子なしで余分に受け取った量 (kB)',
  );
  await expect(page.getByTestId('cache-extra')).toHaveAttribute('data-extra', '354000');
  await expect(page.getByTestId('cache-extra')).toHaveAttribute('data-extra-total', '680000');
  await expect(page.getByTestId('cache-row-image')).toHaveAttribute('data-extra', '300000');
  await expect(page.getByTestId('cache-last-visit')).toBeDisabled();
  await expect(page.getByTestId('cache-deploy')).toBeDisabled();
  await page.getByTestId('rulebreak-http-cache-show').click();
  await expect(page.getByTestId('cache-timeline')).toBeInViewport();
  // The visit buttons still choose the visit.
  await page.getByTestId('cache-time-30').click();
  await expect(index).toHaveAttribute('data-browser', 'fetched');
  await expect(index).toHaveAttribute('data-status', '200');
  await expect(index).toHaveAttribute('data-bytes', '12000');
  await expect(index).toHaveAttribute('data-extra', '12000');

  await page.getByTestId('rulebreak-http-cache-toggle').click();
  await expect(page.getByTestId('rulebreak-http-cache-result')).toHaveCount(0);
  await expect(page.getByTestId('cache-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('cache-extra-heading')).toHaveCount(0);
  await expect(page.getByTestId('cache-time-30')).toHaveAttribute('aria-selected', 'true');
  await expect(index).toHaveAttribute('data-browser', 'revalidated-304');
  await expect(index).toHaveAttribute('data-status', '304');
  await expect(index).toHaveAttribute('data-bytes', '0');
});

test('TC-2839: on a phone the timeline table says it scrolls sideways and keeps the file names in place', async ({
  page,
  demoPage,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demoPage.goto('/networking/http-cache');
  await page.getByTestId('cache-guess-revalidate').click();
  await page.getByTestId('cache-reveal-button').click();
  await expect(page.getByTestId('cache-table-scroll-hint')).toContainText('横にスクロール');
  const table = page.getByTestId('cache-timeline-table');
  await table.scrollIntoViewIfNeeded();
  await table.evaluate((el) => (el.scrollLeft = 400));
  await expect(page.getByTestId('cache-row-index').locator('td').first()).toBeInViewport();
});
