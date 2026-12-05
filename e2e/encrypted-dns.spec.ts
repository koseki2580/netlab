import { expect, test } from './fixtures/harness';

/** REQ-384 — encrypted DNS: predict which method dodges a port block, then compare (TC-1882). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1882: a wrong prediction is marked; only plain DNS is readable, only DoH dodges a port block', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/encrypted-dns');
  await expect(page.getByTestId('edns-reveal-button')).toBeDisabled();
  await page.getByTestId('edns-guess-dot').click();
  await page.getByTestId('edns-reveal-button').click();
  await expect(page.getByTestId('edns-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('edns-do53-readName')).toHaveAttribute('data-can', 'true');
  await expect(page.getByTestId('edns-doh-readName')).toHaveAttribute('data-can', 'false');
  await expect(page.getByTestId('edns-doq-blockByPortAlone')).toHaveAttribute('data-can', 'true');
  await expect(page.getByTestId('edns-doh-blockByPortAlone')).toHaveAttribute('data-can', 'false');
  await expect(page.getByTestId('edns-table')).toContainText('UDP 853');
  await expect(page.getByTestId('edns-table')).toContainText('RFC 9250');
  await expect(page.getByTestId('edns-limits')).toContainText('ECH');
});

test('TC-3113: after the reveal, using DoQ reaches the private-over-UDP challenge and DoT does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/encrypted-dns');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('edns-guess-doh').click();
  await page.getByTestId('edns-reveal-button').click();
  const first = page.getByTestId('challenge-private-over-udp');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-private-over-udp-hint')).toHaveCount(0);
  await page.getByTestId('challenge-private-over-udp-hint-button').click();
  await expect(page.getByTestId('challenge-private-over-udp-hint')).toBeVisible();
  await page.getByTestId('edns-use-dot').click();
  await expect(page.getByTestId('edns-use-result')).toHaveAttribute('data-method', 'dot');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('edns-use-doq').click();
  await expect(page.getByTestId('edns-use-result')).toContainText('UDP 853');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-private-over-udp-why')).toContainText('RFC 9250');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
