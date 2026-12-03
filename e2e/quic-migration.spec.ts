import { expect, test } from './fixtures/harness';

/** REQ-393 — QUIC connection migration and 0-RTT (TC-1977, TC-1978). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1977: after a wrong guess, TCP is reopened (180 ms) while QUIC keeps its connection (60 ms)', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/quic-migration');
  await expect(page.getByTestId('qm-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('qm-table')).toHaveCount(0);
  await page.getByTestId('qm-guess-both-continue').click();
  await page.getByTestId('qm-reveal-button').click();
  await expect(page.getByTestId('qm-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('qm-lookup-tcp')).toHaveAttribute('data-matched', 'false');
  await expect(page.getByTestId('qm-lookup-quic')).toHaveAttribute('data-matched', 'true');
  await expect(page.getByTestId('qm-row-tcp-new-network')).toHaveAttribute('data-ms', '180');
  await expect(page.getByTestId('qm-row-quic-new-network')).toHaveAttribute('data-ms', '60');
  await expect(page.getByTestId('qm-row-tcp-port-only')).toHaveAttribute('data-ms', '80');
  await expect(page.getByTestId('qm-row-quic-port-only')).toHaveAttribute('data-survives', 'true');
});

test('TC-1978: time to first byte follows the RTT, and POST gets no 0-RTT gain', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/quic-migration');
  await page.getByTestId('qm-guess-tcp-breaks').click();
  await page.getByTestId('qm-reveal-button').click();
  await expect(page.getByTestId('qm-reveal')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('qm-ttfb-tcp-tls')).toHaveAttribute('data-ms', '180');
  await expect(page.getByTestId('qm-ttfb-quic')).toHaveAttribute('data-ms', '120');
  await expect(page.getByTestId('qm-ttfb-quic-0rtt')).toHaveAttribute('data-ms', '60');
  await page.getByTestId('qm-rtt').fill('100');
  await expect(page.getByTestId('qm-ttfb-tcp-tls')).toHaveAttribute('data-ms', '300');
  await expect(page.getByTestId('qm-ttfb-quic-0rtt')).toHaveAttribute('data-ms', '100');
  await page.getByTestId('qm-method-POST').click();
  await expect(page.getByTestId('qm-ttfb-quic-0rtt')).toHaveAttribute('data-ms', '200');
  await expect(page.getByTestId('qm-method-note')).toHaveAttribute('data-zero-rtt', 'false');
});

test('TC-2948: after an estimate, the smallest RTT where 0-RTT QUIC saves 300 ms reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/quic-migration');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('qm-guess-tcp-breaks').click();
  await page.getByTestId('qm-reveal-button').click();

  const first = page.getByTestId('challenge-zero-rtt-saving');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-zero-rtt-saving-hint')).toHaveCount(0);
  await page.getByTestId('challenge-zero-rtt-saving-hint-button').click();
  await expect(page.getByTestId('challenge-zero-rtt-saving-hint')).toBeVisible();

  await page.getByTestId('challenge-zero-rtt-saving-estimate-input').fill('300');
  await page.getByTestId('challenge-zero-rtt-saving-estimate-set').click();
  await page.getByTestId('qm-rtt').fill('140');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('qm-rtt').fill('150');
  await expect(page.getByTestId('qm-ttfb-tcp-tls')).toHaveAttribute('data-ms', '450');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-zero-rtt-saving-why')).toBeVisible();
  await expect(page.getByTestId('challenge-zero-rtt-saving-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3024: with the fresh-connection-ID rule off, the phone keeps 5f1c9a02d4e7b318 on mobile data and is still found; restoring brings back the spare ID and the learner’s RTT', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/quic-migration');
  await page.getByTestId('qm-guess-tcp-breaks').click();
  await page.getByTestId('qm-reveal-button').click();
  // The learner's own setting, which must survive the rule break.
  await page.getByTestId('qm-rtt').fill('100');
  const id = 'rulebreak-quic-fresh-cid';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-server-loses`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-without`)).toContainText('5f1c9a02d4e7b318');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('60 ms と 60 ms');
  await expect(page.getByTestId('qm-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('qm-rule-off')).toContainText('5f1c9a02d4e7b318');
  const quic = page.getByTestId('qm-lookup-quic');
  await expect(quic).toHaveAttribute('data-key', '5f1c9a02d4e7b318');
  await expect(quic).toHaveAttribute('data-matched', 'true');
  // The prediction is locked while the rule is off.
  await expect(page.getByTestId(`${id}-guess-linkable`)).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('qm-lookup')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('qm-rule-off')).toHaveCount(0);
  await expect(quic).toHaveAttribute('data-key', 'b7e04d3c91a2f650');
  await expect(page.getByTestId('qm-rtt')).toHaveValue('100');
  await expect(page.getByTestId('qm-ttfb-tcp-tls')).toHaveAttribute('data-ms', '300');
});
