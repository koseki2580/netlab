import { expect, test } from './fixtures/harness';

/** REQ-387 — BFD: predict the outage with default OSPF timers, compare, tune (TC-1913). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1913: default OSPF loses 40.2 s of traffic, BFD 50 ms × 3 only 350 ms, and the timers can be set', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bfd');
  await expect(page.getByTestId('bfd-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('bfd-table')).toHaveCount(0);
  await page.getByTestId('bfd-guess-ten-seconds').click();
  await page.getByTestId('bfd-reveal-button').click();
  await expect(page.getByTestId('bfd-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('bfd-row-ospf-default')).toHaveAttribute('data-outage', '40200');
  await expect(page.getByTestId('bfd-row-bfd-50')).toHaveAttribute('data-outage', '350');
  await expect(page.getByTestId('bfd-custom')).toHaveAttribute('data-detect', '900');
  await page.getByTestId('bfd-multiplier').fill('5');
  await expect(page.getByTestId('bfd-custom')).toHaveAttribute('data-detect', '1500');
});

test('TC-2669, TC-2822: after the reveal, 100 ms × 3 reaches the first challenge and 150 ms × 3 does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bfd');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('bfd-guess-forty-seconds').click();
  await page.getByTestId('bfd-reveal-button').click();
  const first = page.getByTestId('challenge-loss-limit');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-loss-limit-hint')).toHaveCount(0);
  await page.getByTestId('challenge-loss-limit-hint-button').click();
  await expect(page.getByTestId('challenge-loss-limit-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-loss-limit-estimate-question')).toContainText(
    '失われるパケットを 500 以下にできる最も長い送信間隔は何 ms？',
  );
  await page.getByTestId('challenge-loss-limit-estimate-input').fill('150');
  await page.getByTestId('challenge-loss-limit-estimate-set').click();
  await page.getByTestId('bfd-interval').fill('150');
  await expect(page.getByTestId('bfd-custom')).toHaveAttribute('data-detect', '450');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('bfd-interval').fill('100');
  await expect(page.getByTestId('bfd-custom')).toHaveAttribute('data-detect', '300');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-loss-limit-why')).toBeVisible();
  await expect(page.getByTestId('challenge-loss-limit-estimate-result')).toContainText(
    '200 ms を忘れると',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2783, TC-2823: if OSPF ignores BFD going down, BFD 300 ms × 3 loses 40,200 packets like plain OSPF; restoring the rule brings back 900 ms', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bfd');
  await page.getByTestId('bfd-guess-ten-seconds').click();
  await page.getByTestId('bfd-reveal-button').click();
  const id = 'rulebreak-bfd-tells-routing';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-as-with-bfd`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('900 ms');
  await expect(page.getByTestId(`${id}-with`)).toContainText('1,100 個');
  await expect(page.getByTestId(`${id}-without`)).toContainText('40.2 秒');
  await expect(page.getByTestId(`${id}-without`)).toContainText('40,200 個');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('40,200 個');
  const custom = page.getByTestId('bfd-custom');
  await expect(custom).toHaveAttribute('data-detect', '40000');
  await expect(custom).toHaveAttribute('data-bfd-detect', '900');
  await expect(custom).toContainText('BFD は 900 ms で気づきましたが');
  await expect(custom).toContainText('40.0 s 後');
  await expect(page.getByTestId('bfd-row-bfd-300')).toHaveAttribute('data-outage', '40200');
  await expect(page.getByTestId('bfd-row-ospf-default')).toHaveAttribute('data-outage', '40200');
  // The table is on screen and its BFD rows are labelled as computed with the rule off.
  await expect(page.getByTestId('bfd-table')).toBeInViewport();
  await expect(page.getByTestId('bfd-table-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('bfd-row-bfd-300-rule-off')).toBeVisible();
  await expect(page.getByTestId('bfd-row-ospf-default-rule-off')).toHaveCount(0);
  // The timers are held while the rule is off.
  await expect(page.getByTestId('bfd-interval')).toBeDisabled();
  await expect(page.getByTestId('bfd-tune-locked')).toBeVisible();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveCount(0);
  await expect(custom).toHaveAttribute('data-detect', '900');
  await expect(custom).not.toContainText('気づきましたが');
  await expect(page.getByTestId('bfd-row-bfd-300')).toHaveAttribute('data-outage', '1100');
  await expect(page.getByTestId('bfd-table-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('bfd-row-bfd-300-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('bfd-interval')).toBeEnabled();
});
