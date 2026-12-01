import { expect, test } from './fixtures/harness';

/** REQ-414 — Multipath TCP: predict the Wi-Fi loss, failover, fallback, and bottleneck shares (TC-2188, TC-2189). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2188: losing Wi-Fi 4 s in, MPTCP carries on over LTE and finishes at 12 s; with MP_CAPABLE stripped it breaks like TCP', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/mptcp');
  await expect(page.getByTestId('mptcp-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('mptcp-downloads')).toHaveCount(0);
  await page.getByTestId('mptcp-guess-breaks').click();
  await page.getByTestId('mptcp-reveal-button').click();
  await expect(page.getByTestId('mptcp-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('mptcp-time-wifi')).toHaveAttribute('data-seconds', '10');
  await expect(page.getByTestId('mptcp-time-both')).toHaveAttribute('data-seconds', '6.67');
  await expect(page.getByTestId('mptcp-failover-tcp')).toHaveAttribute('data-finished', 'false');
  await expect(page.getByTestId('mptcp-failover-tcp')).toHaveAttribute('data-mb', '20');
  await expect(page.getByTestId('mptcp-failover-mptcp')).toHaveAttribute('data-mb', '30');
  await expect(page.getByTestId('mptcp-failover-mptcp')).toHaveAttribute('data-finish', '12');
  await page.getByTestId('mptcp-option-stripped').click();
  await expect(page.getByTestId('mptcp-failover-mptcp')).toHaveAttribute('data-mode', 'tcp');
  await expect(page.getByTestId('mptcp-failover-mptcp')).toHaveAttribute('data-finished', 'false');
});

test('TC-2189: on a shared bottleneck uncoupled subflows take 67 % (80 % with four), coupled LIA takes 50 %', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/mptcp');
  await page.getByTestId('mptcp-guess-slower').click();
  await page.getByTestId('mptcp-reveal-button').click();
  await expect(page.getByTestId('mptcp-reveal')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('mptcp-share')).toHaveAttribute('data-pct', '67');
  await expect(page.getByTestId('mptcp-share')).toHaveAttribute('data-mptcp', '20');
  await page.getByTestId('mptcp-subflows').fill('4');
  await expect(page.getByTestId('mptcp-share')).toHaveAttribute('data-pct', '80');
  await page.getByTestId('mptcp-cc-coupled').click();
  await expect(page.getByTestId('mptcp-share')).toHaveAttribute('data-pct', '50');
  await expect(page.getByTestId('mptcp-share')).toHaveAttribute('data-tcp', '15');
});

test('TC-2685: after the reveal, stripping MP_CAPABLE with Wi-Fi lost at 4 s reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/mptcp');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('mptcp-guess-slower').click();
  await page.getByTestId('mptcp-reveal-button').click();
  const first = page.getByTestId('challenge-break-it');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-break-it-hint')).toHaveCount(0);
  await page.getByTestId('challenge-break-it-hint-button').click();
  await expect(page.getByTestId('challenge-break-it-hint')).toBeVisible();
  await page.getByTestId('mptcp-option-stripped').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-break-it-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2866: without coupled congestion control, 4 subflows take 24 of 30 Mbit/s (80 %); the share view is locked and labelled, and restoring brings back the learner’s settings', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/mptcp');
  await page.getByTestId('mptcp-guess-slower').click();
  await page.getByTestId('mptcp-reveal-button').click();
  await page.getByTestId('mptcp-cc-coupled').click();
  const share = page.getByTestId('mptcp-share');
  await expect(share).toHaveAttribute('data-pct', '50');
  const id = 'rulebreak-mptcp-coupled-cc';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-half`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('15 Mbit/s（50 %）');
  await expect(page.getByTestId(`${id}-without`)).toContainText('24 Mbit/s（80 %）');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('6 Mbit/s');
  await expect(page.getByTestId('mptcp-share-view')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('mptcp-rule-off')).toContainText('規則なし');
  await expect(share).toHaveAttribute('data-pct', '80');
  await expect(share).toHaveAttribute('data-mptcp', '24');
  await expect(share).toHaveAttribute('data-tcp', '6');
  await expect(page.getByTestId('mptcp-subflows')).toBeDisabled();
  await expect(page.getByTestId('mptcp-subflows')).toHaveValue('4');
  await expect(page.getByTestId('mptcp-cc-coupled')).toBeDisabled();
  await expect(page.getByTestId('mptcp-cc-uncoupled')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('mptcp-share-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('mptcp-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('mptcp-subflows')).toBeEnabled();
  await expect(page.getByTestId('mptcp-subflows')).toHaveValue('2');
  await expect(page.getByTestId('mptcp-cc-coupled')).toHaveAttribute('aria-selected', 'true');
  await expect(share).toHaveAttribute('data-pct', '50');
});
