import { expect, test } from './fixtures/harness';

/** REQ-439 — Real-time web: predict short polling's cost, compare three ways, then which requests may be resent (TC-2508). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2508: short polling sends 12 requests and waits 2.5 s on average, a WebSocket 1 handshake; only idempotent requests are safe to resend', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/websocket');

  await expect(page.getByTestId('ws-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('ws-results')).toHaveCount(0);
  await page.getByTestId('ws-guess-events-full').click();
  await page.getByTestId('ws-reveal-button').click();
  await expect(page.getByTestId('ws-reveal')).toHaveAttribute('data-right', 'false');
  const short = page.getByTestId('ws-row-short');
  await expect(short).toHaveAttribute('data-requests', '12');
  await expect(short).toHaveAttribute('data-delay', '2525');
  await expect(page.getByTestId('ws-row-long')).toHaveAttribute('data-requests', '6');
  await expect(page.getByTestId('ws-row-websocket')).toHaveAttribute('data-bytes', '1254');
  await page.getByTestId('ws-poll').fill('1');
  await expect(short).toHaveAttribute('data-requests', '60');
  await expect(short).toHaveAttribute('data-delay', '525');
  await page.getByTestId('ws-from-client').click();
  await expect(page.getByTestId('ws-header')).toHaveAttribute('data-bytes', '6');

  await expect(page.getByTestId('idem-reveal-button')).toBeDisabled();
  for (const id of ['get-feed', 'put-name', 'delete-item', 'post-order', 'patch-points']) {
    await page.getByTestId(`idem-guess-${id}-yes`).click();
  }
  await page.getByTestId('idem-reveal-button').click();
  await expect(page.getByTestId('idem-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('idem-row-put-name')).toHaveAttribute('data-same', 'true');
  await expect(page.getByTestId('idem-row-post-order')).toHaveAttribute('data-same', 'false');
});

test('TC-2643: after the reveal, making long polling cost more than 5 s short polling reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/websocket');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('ws-guess-all-half').click();
  await page.getByTestId('ws-reveal-button').click();

  const first = page.getByTestId('challenge-long-costs-more');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-long-costs-more-hint')).toHaveCount(0);
  await page.getByTestId('challenge-long-costs-more-hint-button').click();
  await expect(page.getByTestId('challenge-long-costs-more-hint')).toBeVisible();

  await page.getByTestId('ws-every').fill('4');
  await expect(page.getByTestId('ws-row-long')).toHaveAttribute('data-requests', '15');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-long-costs-more-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2857: with the retry rule off, the client resends all 5 requests and the server ends with 2 orders and 20 points; restoring returns 1 order and 15', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/websocket');
  for (const id of ['get-feed', 'put-name', 'delete-item', 'post-order', 'patch-points']) {
    await page.getByTestId(`idem-guess-${id}-no`).click();
  }
  await page.getByTestId('idem-reveal-button').click();
  const end = page.getByTestId('idem-end');
  await expect(end).toHaveAttribute('data-orders', '1');
  await expect(end).toHaveAttribute('data-points', '15');
  const id = 'rulebreak-websocket-retry';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-post-only`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('注文 1 件、points = 15');
  await expect(page.getByTestId(`${id}-without`)).toContainText('注文 2 件、points = 20');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('5 ポイント');
  await expect(page.getByTestId('idem-end-view')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('idem-rule-off')).toContainText('規則なし');
  await expect(end).toHaveAttribute('data-orders', '2');
  await expect(end).toHaveAttribute('data-points', '20');
  await expect(end).toHaveAttribute('data-resent', '5');
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('idem-end-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('idem-rule-off')).toHaveCount(0);
  await expect(end).toHaveAttribute('data-orders', '1');
  await expect(end).toHaveAttribute('data-resent', '3');
});
