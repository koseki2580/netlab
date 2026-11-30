import { expect, test } from './fixtures/harness';

/** REQ-445 — BGP graceful restart: predict traffic loss in a restart and in a real failure (TC-2578). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2578: GR keeps traffic through a control-plane restart, but a C-bit-0 BFD lets it hide a dead router for the Restart Time', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-graceful-restart');
  await expect(page.getByTestId('bgpgr-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('bgpgr-cp')).toHaveCount(0);
  await page.getByTestId('bgpgr-guess-neither').click();
  await page.getByTestId('bgpgr-reveal-button').click();
  await expect(page.getByTestId('bgpgr-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('bgpgr-loss-nogr')).toHaveAttribute('data-loss-ms', '60000');
  await expect(page.getByTestId('bgpgr-loss-gr')).toHaveAttribute('data-loss-ms', '0');
  await page.getByTestId('bgpgr-cp-restart').fill('150000');
  await expect(page.getByTestId('bgpgr-loss-gr')).toHaveAttribute('data-loss-ms', '45000');

  await expect(page.getByTestId('bgpgr-dead-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('bgpgr-dead')).toHaveCount(0);
  await page.getByTestId('bgpgr-dead-guess-under-second').click();
  await page.getByTestId('bgpgr-dead-reveal-button').click();
  await expect(page.getByTestId('bgpgr-dead-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('bgpgr-row-gr-c0')).toHaveAttribute('data-loss-ms', '120900');
  await expect(page.getByTestId('bgpgr-row-gr-c1')).toHaveAttribute('data-loss-ms', '900');
  await expect(page.getByTestId('bgpgr-row-gr-nobfd')).toHaveAttribute('data-loss-ms', '210000');
  await page.getByTestId('bgpgr-restart-time').fill('60000');
  await expect(page.getByTestId('bgpgr-row-gr-c0')).toHaveAttribute('data-loss-ms', '60900');
});

test('TC-2663, TC-2746, TC-2827: after the reveal and an estimate, a session back at 120 s is the longest that GR still covers', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-graceful-restart');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('bgpgr-guess-both').click();
  await page.getByTestId('bgpgr-reveal-button').click();
  const first = page.getByTestId('challenge-longest-safe-restart');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-longest-safe-restart-hint')).toHaveCount(0);
  await page.getByTestId('challenge-longest-safe-restart-hint-button').click();
  await expect(page.getByTestId('challenge-longest-safe-restart-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-longest-safe-restart-estimate-question')).toContainText(
    'セッションが戻るまでの最長の時間は何秒？（スライダーは 15〜240 秒、15 秒刻み）',
  );
  await page.getByTestId('challenge-longest-safe-restart-estimate-input').fill('105');
  await page.getByTestId('challenge-longest-safe-restart-estimate-set').click();
  await page.getByTestId('bgpgr-cp-restart').fill('120000');
  await expect(page.getByTestId('bgpgr-loss-gr')).toHaveAttribute('data-loss-ms', '0');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-longest-safe-restart-why')).toBeVisible();
  await expect(page.getByTestId('challenge-longest-safe-restart-estimate-result')).toContainText(
    'End-of-RIB まで Restart Time に収める必要はありません',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2789, TC-2827: a helper that ignores the Restart Time never deletes a dead router’s stale routes; restoring it brings back 120.9 s', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-graceful-restart');
  await page.getByTestId('bgpgr-dead-guess-restart').click();
  await page.getByTestId('bgpgr-dead-reveal-button').click();
  await expect(page.getByTestId('bgpgr-row-gr-c0')).toHaveAttribute('data-loss-ms', '120900');
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-bgpgr-restart-time-guess-same').click();
  await page.getByTestId('rulebreak-bgpgr-restart-time-toggle').click();
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-with')).toContainText('120.9 秒');
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-without')).toContainText(
    '回復しません',
  );
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-protects')).toContainText('120.9 秒');
  await expect(page.getByTestId('bgpgr-row-gr-c0')).toHaveAttribute('data-loss-ms', 'Infinity');
  await expect(page.getByTestId('bgpgr-dead-reveal')).toHaveAttribute('data-right', 'true');
  // The timeline and table are on screen, labelled as rule-off where the rule changed them.
  await expect(page.getByTestId('bgpgr-dead-view')).toBeInViewport();
  await expect(page.getByTestId('bgpgr-dead-view')).toHaveAttribute('data-rule', 'off');
  await expect(page.getByTestId('bgpgr-dead-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('bgpgr-row-gr-c0-rule-off')).toBeVisible();
  await expect(page.getByTestId('bgpgr-row-nogr-bfd-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('bgpgr-restart-time')).toBeDisabled();
  await page.getByTestId('rulebreak-bgpgr-restart-time-toggle').click();
  await expect(page.getByTestId('rulebreak-bgpgr-restart-time-result')).toHaveCount(0);
  await expect(page.getByTestId('bgpgr-row-gr-c0')).toHaveAttribute('data-loss-ms', '120900');
  await expect(page.getByTestId('bgpgr-dead-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('bgpgr-row-gr-c0-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('bgpgr-restart-time')).toBeEnabled();
});
