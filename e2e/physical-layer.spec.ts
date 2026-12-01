import { expect, test } from './fixtures/harness';

/** REQ-390 — the physical layer: duplex mismatch, PoE budget, LLDP (TC-1945..TC-1947). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1945: the auto side of a fixed full-duplex link falls back to half; errors grow with load', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  await expect(page.getByTestId('phy-reveal-button')).toBeDisabled();
  await page.getByTestId('phy-guess-100-full').click();
  await page.getByTestId('phy-reveal-button').click();
  await expect(page.getByTestId('phy-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('phy-a-result')).toHaveText('100 Mbit/s 全二重');
  await expect(page.getByTestId('phy-b-result')).toHaveText('100 Mbit/s 半二重');
  const late = page.getByTestId('phy-b-lateCollisions');
  const atHalf = Number(await late.textContent());
  expect(atHalf).toBeGreaterThan(0);
  expect(Number(await page.getByTestId('phy-a-fcsErrors').textContent())).toBe(atHalf);
  await expect(page.getByTestId('phy-a-lateCollisions')).toHaveText('0');
  await page.getByTestId('phy-load').fill('90');
  await expect.poll(async () => Number(await late.textContent())).toBeGreaterThan(atHalf);
  await page.getByTestId('phy-b-setting').selectOption('100-full');
  await expect(page.getByTestId('phy-b-lateCollisions')).toHaveText('0');
  await page.getByTestId('phy-b-setting').selectOption('10-full');
  await expect(page.getByTestId('phy-outcome')).toContainText('リンクしない');
});

test('TC-1946: allocated by class, port 24 stays off; negotiated over LLDP, every port powers up', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  await expect(page.getByTestId('phy-poe-reveal-button')).toBeDisabled();
  await page.getByTestId('phy-poe-guess-yes').click();
  await page.getByTestId('phy-poe-reveal-button').click();
  await expect(page.getByTestId('phy-poe-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('phy-poe-allocated')).toHaveText('355.6 W / 370 W');
  await expect(page.getByTestId('phy-poe-drawn')).toHaveText('214 W');
  await expect(page.getByTestId('phy-poe-denied')).toHaveText('24');
  await expect(page.getByTestId('phy-port-24')).toHaveAttribute('data-powered', 'false');
  await page.getByTestId('phy-poe-mode-lldp').click();
  await expect(page.getByTestId('phy-poe-allocated')).toHaveText('276 W / 370 W');
  await expect(page.getByTestId('phy-poe-denied')).toHaveText('なし');
  await expect(page.getByTestId('phy-port-24')).toHaveAttribute('data-powered', 'true');
});

test('TC-1947: each device lists only the devices at the other end of its own cables', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  const rows = page.getByTestId('phy-lldp-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('access-1');
  await expect(rows.nth(0)).toContainText('Gi1/0/48');
  await expect(rows.nth(0)).toContainText('120 s');
  await expect(page.getByTestId('phy-lldp-table')).not.toContainText('ap-3f');
  await page.getByTestId('phy-lldp-ap-3f').click();
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('access-2');
  await expect(rows.nth(0)).toContainText('Gi1/0/17');
});

test('TC-2673: after the reveal, fixing only the PC at 100 Mbit/s full reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('phy-guess-100-half').click();
  await page.getByTestId('phy-reveal-button').click();
  const first = page.getByTestId('challenge-pc-only');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-pc-only-hint')).toHaveCount(0);
  await page.getByTestId('challenge-pc-only-hint-button').click();
  await expect(page.getByTestId('challenge-pc-only-hint')).toBeVisible();
  await page.getByTestId('phy-b-setting').selectOption('100-full');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-pc-only-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2692: next to each dropdown the page says what that side concluded and from what, and the reveal marks the guess', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  await page.getByTestId('phy-guess-100-full').click();
  await expect(page.getByTestId('phy-guess-100-full')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('phy-guess-100-half')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('phy-reveal-button').click();
  await expect(page.getByTestId('phy-guess-100-full')).toContainText('✗');
  await expect(page.getByTestId('phy-guess-100-half')).toContainText('✓');
  await expect(page.getByTestId('phy-a-setting').locator('option[value="100-full"]')).toHaveText(
    '固定 100 Mbit/s 全二重',
  );
  await expect(page.getByTestId('phy-a-concluded')).toContainText(
    '100 Mbit/s 全二重（設定どおり）',
  );
  await expect(page.getByTestId('phy-b-concluded')).toContainText('100 Mbit/s 半二重');
  await expect(page.getByTestId('phy-b-concluded')).toContainText('信号から検出');
  await page.getByTestId('phy-a-setting').selectOption('auto');
  await expect(page.getByTestId('phy-b-concluded')).toContainText('ネゴシエーション');
  await page.getByTestId('phy-a-setting').selectOption('10-full');
  await page.getByTestId('phy-b-setting').selectOption('100-full');
  await expect(page.getByTestId('phy-a-concluded')).toContainText('リンクなし');
});

test('TC-2934: with LLDP forwarded, access-1 lists all three other devices on its one cable; restoring brings back the learner’s device', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/physical-layer');
  // The learner's own choice of device, which comes back after the rule is restored.
  await page.getByTestId('phy-lldp-ap-3f').click();
  const id = 'rulebreak-physical-lldp-filter';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-one`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('隣接機器は 1 台');
  await expect(page.getByTestId(`${id}-without`)).toContainText('3 台（core-1、access-2、ap-3f）');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('1 つのポートに 3 台');
  // The table the rule changes: access-1's, with three neighbours on Gi1/0/48, labelled.
  const table = page.getByTestId('phy-lldp-table');
  await expect(page.getByTestId('phy-lldp-rule-off')).toContainText('規則なし');
  await expect(table).toHaveAttribute('data-rows', '3');
  await expect(table).toContainText('access-1 の隣接機器');
  await expect(table).toContainText('ap-3f');
  await expect(page.getByTestId('phy-lldp-core-1')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('phy-lldp-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('phy-lldp-rule-off')).toHaveCount(0);
  await expect(table).toContainText('ap-3f の隣接機器');
  await expect(table).toHaveAttribute('data-rows', '1');
  await expect(page.getByTestId('phy-lldp-core-1')).toBeEnabled();
});
