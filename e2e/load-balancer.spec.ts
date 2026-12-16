import { expect, test } from './fixtures/harness';

/** REQ-373 — predict, compare three algorithms, use a health check, and send one request (TC-1794). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1794: least connections evens out the long requests; a down server gets none; the VIP is rewritten', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/load-balancer');
  await expect(page.getByTestId('lb-reveal-button')).toBeDisabled();
  await page.getByTestId('lb-guess-least-connections').click();
  await page.getByTestId('lb-reveal-button').click();
  await expect(page.getByTestId('lb-reveal')).toHaveAttribute('data-right', 'true');

  const server = (name: string) =>
    page.getByTestId('lb-servers').locator(`[data-server="${name}"]`);
  await expect(server('web1')).toHaveAttribute('data-peak', '3');
  await expect(server('web2')).toHaveAttribute('data-peak', '1');
  await page.getByTestId('lb-algorithm-least-connections').click();
  await expect(server('web1')).not.toHaveAttribute('data-peak', '3');

  await page.getByTestId('lb-up-web2').click();
  await expect(server('web2')).toHaveAttribute('data-requests', '0');

  await page.getByTestId('lb-row-2').click();
  await page.getByTestId('lb-send-button').click();
  await expect(page.getByTestId('lb-sent')).toContainText('203.0.113.10:80');
  await expect(page.getByTestId('lb-sent')).toContainText('書き換え');
});

test('TC-2683: after the reveal, least connections with every server in reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/load-balancer');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('lb-guess-round-robin').click();
  await page.getByTestId('lb-reveal-button').click();
  const first = page.getByTestId('challenge-busiest-two');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-busiest-two-hint')).toHaveCount(0);
  await page.getByTestId('challenge-busiest-two-hint-button').click();
  await expect(page.getByTestId('challenge-busiest-two-hint')).toBeVisible();
  await page.getByTestId('lb-algorithm-least-connections').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-busiest-two-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2937: without a health check, least connections sends 9 of 12 requests to the dead web2; restoring brings back the learner’s settings', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/load-balancer');
  await page.getByTestId('lb-guess-least-connections').click();
  await page.getByTestId('lb-reveal-button').click();
  // The learner's own settings, which come back after the rule is restored.
  await page.getByTestId('lb-algorithm-source-hash').click();
  await page.getByTestId('lb-up-web3').click();
  const id = 'rulebreak-lb-health-check';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-share`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('12 件を 6 件と 6 件で分けます');
  await expect(page.getByTestId(`${id}-without`)).toContainText('12 件のうち 9 件を web2 に送り');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('12 件中 4 件');
  // The view the rule changes: web2 gets 9 requests, all refused, labelled.
  await expect(page.getByTestId('lb-rule-off')).toContainText('規則なし');
  const server = (name: string) =>
    page.getByTestId('lb-servers').locator(`[data-server="${name}"]`);
  await expect(server('web2')).toHaveAttribute('data-requests', '9');
  await expect(server('web2')).toHaveAttribute('data-failed', '9');
  await expect(server('web2')).toContainText('9 件すべて拒否');
  await expect(server('web1')).toHaveAttribute('data-requests', '3');
  await expect(page.getByTestId('lb-algorithm-least-connections')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('lb-algorithm-round-robin')).toBeDisabled();
  await expect(page.getByTestId('lb-up-web2')).toBeDisabled();
  await expect(page.getByTestId('lb-send-button')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('lb-servers')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('lb-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('lb-algorithm-source-hash')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('lb-up-web3')).not.toBeChecked();
  await expect(server('web3')).toHaveAttribute('data-requests', '0');
  await expect(server('web2')).toHaveAttribute('data-failed', '0');
});

test('TC-3570: no peak and no algorithm choice before the prediction; the result waits for the packet, sent by the row’s client', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/load-balancer');
  await expect(page.getByTestId('lb-reveal-button')).toBeVisible();
  for (const id of ['lb-algorithms', 'lb-servers', 'lb-send'])
    await expect(page.getByTestId(id)).toHaveCount(0);
  await page.getByTestId('lb-guess-round-robin').click();
  await page.getByTestId('lb-reveal-button').click();
  await expect(page.getByTestId('lb-reveal')).toHaveAttribute('data-right', 'false');

  await page.getByTestId('lb-row-2').click();
  await page.getByTestId('lb-send-button').click();
  await expect(page.getByTestId('lb-sending')).toBeVisible();
  await expect(page.getByTestId('lb-sent')).toHaveCount(0);
  await expect(page.getByTestId('lb-sent')).toContainText('web2', { timeout: 20_000 });
  await expect(page.getByTestId('canvas-packet')).toHaveAttribute('data-moving', 'false');
  await expect(page.getByTestId('netlab-canvas')).toContainText('198.51.100.11');
});
