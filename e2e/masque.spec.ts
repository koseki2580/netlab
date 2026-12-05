import { expect, test } from './fixtures/harness';

/** REQ-379 — MASQUE: predict who links you and the site, then compare setups (TC-1853). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1853: with two relays nobody links you to the site; with one proxy the proxy does', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/masque');
  await expect(page.getByTestId('masque-reveal-button')).toBeDisabled();
  await page.getByTestId('masque-guess-relay2').click();
  await page.getByTestId('masque-reveal-button').click();
  await expect(page.getByTestId('masque-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('masque-relay1-clientIp')).toHaveAttribute('data-known', 'true');
  await expect(page.getByTestId('masque-relay1-site')).toHaveAttribute('data-known', 'false');
  await expect(page.getByTestId('masque-relay2-clientIp')).toHaveAttribute('data-known', 'false');
  await expect(page.getByTestId('masque-links')).toContainText('両方を知る者はいません');
  await expect(page.getByTestId('masque-segments')).toContainText('192.0.2.10 → 198.51.100.7');
  await page.getByTestId('masque-setup-one-proxy').click();
  await expect(page.getByTestId('masque-relay2-clientIp')).toHaveAttribute('data-known', 'true');
  await expect(page.getByTestId('masque-links')).toContainText('プロキシが');
  await page.getByTestId('masque-setup-direct').click();
  await expect(page.getByTestId('masque-wifi-site')).toHaveAttribute('data-known', 'true');
});

test('TC-3109: switching to one proxy hides the site from the Wi-Fi while the proxy links you, and the challenge is reached', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/masque');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('masque-guess-nobody').click();
  await page.getByTestId('masque-reveal-button').click();

  const first = page.getByTestId('challenge-wifi-blind-one-company');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-wifi-blind-one-company-hint')).toHaveCount(0);
  await page.getByTestId('challenge-wifi-blind-one-company-hint-button').click();
  await expect(page.getByTestId('challenge-wifi-blind-one-company-hint')).toBeVisible();

  // Near miss: direct lets the Wi-Fi see the site itself.
  await page.getByTestId('masque-setup-direct').click();
  await expect(page.getByTestId('masque-wifi-site')).toHaveAttribute('data-known', 'true');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('masque-setup-one-proxy').click();
  await expect(page.getByTestId('masque-wifi-site')).toHaveAttribute('data-known', 'false');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-wifi-blind-one-company-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
