import { expect, test } from './fixtures/harness';

/** REQ-431 — DHCP lease lifecycle: predict when the client notices, then follow its messages (TC-2425). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2425: the client first notices at T1 (4 h), loses the address at 8 h, and keeps it when server B answers the rebind', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-lease');
  await expect(page.getByTestId('dhcp-lease-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('dhcp-lease-result')).toHaveCount(0);
  await page.getByTestId('dhcp-lease-guess-expiry').click();
  await page.getByTestId('dhcp-lease-reveal-button').click();
  await expect(page.getByTestId('dhcp-lease-reveal')).toHaveAttribute('data-right', 'false');

  const result = page.getByTestId('dhcp-lease-result');
  await expect(result).toHaveAttribute('data-first-unanswered', '14400');
  await expect(result).toHaveAttribute('data-address-lost', '28800');
  await expect(
    page.getByTestId('dhcp-lease-events').locator('tr[data-kind="discover"]'),
  ).toHaveAttribute('data-at', '28800');

  await page.getByTestId('dhcp-lease-with-b').click();
  await expect(result).toHaveAttribute('data-address-lost', 'none');
  await expect(result).toHaveAttribute('data-lease-from', 'B');

  await page.getByTestId('dhcp-lease-only-a').click();
  await page.getByTestId('dhcp-lease-length').fill('24');
  await expect(result).toHaveAttribute('data-first-unanswered', '43200');
  await expect(result).toHaveAttribute('data-address-lost', '86400');
});

test('TC-2645: after the reveal, a 24 h lease with only server A reaches the first challenge: the address outlives A by 23 h', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-lease');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('dhcp-lease-guess-t1').click();
  await page.getByTestId('dhcp-lease-reveal-button').click();

  const first = page.getByTestId('challenge-survive-outage');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-survive-outage-hint')).toHaveCount(0);
  await page.getByTestId('challenge-survive-outage-hint-button').click();
  await expect(page.getByTestId('challenge-survive-outage-hint')).toBeVisible();

  await page.getByTestId('dhcp-lease-length').fill('24');
  await expect(page.getByTestId('dhcp-lease-result')).toHaveAttribute('data-address-lost', '86400');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-survive-outage-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2782: a client that never rebinds loses its address at 8 h even with server B up; restoring rebinding keeps it', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-lease');
  await page.getByTestId('dhcp-lease-guess-t1').click();
  await page.getByTestId('dhcp-lease-reveal-button').click();
  const id = 'rulebreak-dhcp-lease-rebind';
  // The learner's own settings: server B on the network, a 12-hour lease.
  await page.getByTestId('dhcp-lease-with-b').click();
  await page.getByTestId('dhcp-lease-length').fill('12');
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-kept`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('7 時間後');
  await expect(page.getByTestId(`${id}-with`)).toContainText('15 時間後');
  await expect(page.getByTestId(`${id}-without`)).toContainText('9 回');
  await expect(page.getByTestId(`${id}-without`)).toContainText('8 時間後');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('15 時間後');
  const result = page.getByTestId('dhcp-lease-result');
  await expect(page.getByTestId('dhcp-lease-with-b')).toHaveAttribute('aria-selected', 'true');
  await expect(result).toHaveAttribute('data-address-lost', '28800');
  await expect(result).toHaveAttribute('data-lease-from', 'none');
  // TC-2833: the lab shows the rule-break's 8-hour case, marked and locked.
  await expect(result).toContainText('規則なし');
  await expect(page.getByTestId('dhcp-lease-rule-off')).toContainText('再バインドなし');
  await expect(page.getByTestId('dhcp-lease-length')).toBeDisabled();
  await expect(page.getByTestId('dhcp-lease-length')).toHaveValue('8');
  await expect(page.getByTestId('dhcp-lease-only-a')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('dhcp-lease-timeline')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveCount(0);
  await expect(result).toHaveAttribute('data-address-lost', 'none');
  await expect(result).toHaveAttribute('data-lease-from', 'B');
  await expect(page.getByTestId('dhcp-lease-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('dhcp-lease-length')).toHaveValue('12');
  await expect(page.getByTestId('dhcp-lease-length')).toBeEnabled();
});
