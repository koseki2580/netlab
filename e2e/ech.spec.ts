import { expect, test } from './fixtures/harness';

/** REQ-378 — ECH: predict what an observer reads, then look at the bytes (TC-1843). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1843: without ECH the site is readable, with ECH only the public name is', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ech');
  await expect(page.getByTestId('ech-reveal-button')).toBeDisabled();
  await page.getByTestId('ech-guess-plain-yes').click();
  await expect(page.getByTestId('ech-reveal-button')).toBeDisabled();
  // The second prediction is wrong on purpose.
  await page.getByTestId('ech-guess-ech-yes').click();
  await page.getByTestId('ech-reveal-button').click();
  await expect(page.getByTestId('ech-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ech-reveal')).toContainText('2 問中 1 問正解');
  await expect(page.getByTestId('ech-mark-plain')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('ech-mark-ech')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ech-readable')).toContainText('clinic.example');
  await page.getByTestId('ech-show-ech').click();
  await expect(page.getByTestId('ech-readable')).toContainText('cdn.example');
  await expect(page.getByTestId('ech-readable')).not.toContainText('clinic');
  await expect(page.getByTestId('ech-hex')).not.toBeEmpty();
  await expect(page.getByTestId('ech-limits')).toContainText('203.0.113.50');
});

test('TC-3119: after the reveal, the ECH bytes reach the public-name challenge and the provider opening the seal reaches the next', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ech');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('ech-guess-plain-yes').click();
  await page.getByTestId('ech-guess-ech-no').click();
  await page.getByTestId('ech-reveal-button').click();
  const first = page.getByTestId('challenge-only-public-name');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-only-public-name-hint')).toHaveCount(0);
  await page.getByTestId('challenge-only-public-name-hint-button').click();
  await expect(page.getByTestId('challenge-only-public-name-hint')).toBeVisible();
  await expect(page.getByTestId('ech-open')).toHaveCount(0);
  await page.getByTestId('ech-show-ech').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-only-public-name-why')).toContainText('cdn.example');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  const second = page.getByTestId('challenge-who-reads-the-site');
  await expect(second).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ech-open').click();
  await expect(page.getByTestId('ech-provider-reads')).toContainText('clinic.example');
  await expect(second).toHaveAttribute('data-reached', 'true');
  // The earlier explanation folds when a later challenge is reached.
  await expect(page.getByTestId('challenge-only-public-name-why')).toHaveCount(0);
  await page.getByTestId('challenge-only-public-name-why-toggle').click();
  await expect(page.getByTestId('challenge-only-public-name-why')).toContainText('cdn.example');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
