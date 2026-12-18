import { expect, test } from './fixtures/harness';

/** REQ-386 — Happy Eyeballs and NAT64: predict, reveal the race, translate (TC-1903). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1903: with IPv6 silently broken the browser is on IPv4 at 280 ms, and DNS64 embeds the address', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/happy-eyeballs');
  await expect(page.getByTestId('he-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('he-table')).toHaveCount(0);
  await page.getByTestId('he-guess-v4-slow').click();
  await page.getByTestId('he-reveal-button').click();
  await expect(page.getByTestId('he-reveal')).toHaveAttribute('data-right', 'false');
  const broken = page.getByTestId('he-happy-v6-broken');
  await expect(broken).toHaveAttribute('data-family', 'IPv4');
  await expect(broken).toHaveAttribute('data-ms', '280');
  await expect(page.getByTestId('he-naive-v6-broken')).toHaveAttribute('data-ms', '21030');
  await expect(page.getByTestId('he-happy-v6-slow')).toHaveAttribute('data-family', 'IPv4');
  // The addresses wait for the two NAT64 questions (REQ-718).
  await expect(page.getByTestId('he-synth')).toHaveCount(0);
  await page.getByTestId('he-nat64-guess-aaaa-embedded').click();
  await page.getByTestId('he-nat64-guess-source-nat64').click();
  await page.getByTestId('he-nat64-send').click();
  await expect(page.getByTestId('he-synth')).toHaveText('64:ff9b::c000:221');
  await page.getByTestId('he-site-198.51.100.7').click();
  await page.getByTestId('he-nat64-guess-aaaa-embedded').click();
  await page.getByTestId('he-nat64-guess-source-nat64').click();
  await page.getByTestId('he-nat64-send').click();
  await expect(page.getByTestId('he-synth')).toHaveText('64:ff9b::c633:6407');
  await expect(page.getByTestId('he-v4')).toHaveText('203.0.113.1 → 198.51.100.7');
});

test('TC-2671, TC-2737, TC-2829: after the reveal and an estimate, a 270 ms delay keeps the slow IPv6 path and reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/happy-eyeballs');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('he-guess-v4-fast').click();
  await page.getByTestId('he-reveal-button').click();
  const first = page.getByTestId('challenge-keep-slow-v6');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-keep-slow-v6-hint')).toHaveCount(0);
  await page.getByTestId('challenge-keep-slow-v6-hint-button').click();
  await expect(page.getByTestId('challenge-keep-slow-v6-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-keep-slow-v6-estimate-question')).toContainText(
    'それでも IPv6 でつながる最短の待ち時間は何 ms？（スライダーは 10〜500 ms、10 ms 刻み）',
  );
  await page.getByTestId('challenge-keep-slow-v6-estimate-input').fill('300');
  await page.getByTestId('challenge-keep-slow-v6-estimate-set').click();
  const slow = page.getByTestId('he-happy-v6-slow');
  await page.getByTestId('he-delay').fill('260');
  await expect(slow).toHaveAttribute('data-family', 'IPv4');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('he-delay').fill('270');
  await expect(slow).toHaveAttribute('data-family', 'IPv6');
  await expect(slow).toHaveAttribute('data-ms', '300');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-keep-slow-v6-why')).toBeVisible();
  await expect(page.getByTestId('challenge-keep-slow-v6-estimate-result')).toContainText(
    '必要より長い値です',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2787, TC-2829: with no Connection Attempt Delay a working IPv6 path still wins at 20 ms but opens 2 connections, and restoring the rule brings back 1', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/happy-eyeballs');
  await page.getByTestId('he-guess-v4-slow').click();
  await page.getByTestId('he-reveal-button').click();
  await expect(page.getByTestId('he-happy-v6-ok')).toHaveAttribute('data-attempts', '1');
  await expect(page.getByTestId('he-happy-v6-broken')).toHaveAttribute('data-ms', '280');

  const toggle = page.getByTestId('rulebreak-happy-eyeballs-toggle');
  await expect(toggle).toBeDisabled();
  await page.getByTestId('rulebreak-happy-eyeballs-guess-v4-wins').click();
  await toggle.click();
  await expect(page.getByTestId('rulebreak-happy-eyeballs-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-happy-eyeballs-with')).toContainText('250 ms');
  await expect(page.getByTestId('rulebreak-happy-eyeballs-without')).toContainText('2 回');
  await expect(page.getByTestId('rulebreak-happy-eyeballs-protects')).toBeVisible();
  await expect(page.getByTestId('he-happy-v6-ok')).toHaveAttribute('data-attempts', '2');
  await expect(page.getByTestId('he-happy-v6-ok')).toHaveAttribute('data-ms', '20');
  await expect(page.getByTestId('he-happy-v6-broken')).toHaveAttribute('data-ms', '30');
  // The table is on screen, labelled as rule-off, and shows the connections opened.
  await expect(page.getByTestId('he-table')).toBeInViewport();
  await expect(page.getByTestId('he-table')).toHaveAttribute('data-rule', 'off');
  await expect(page.getByTestId('he-table-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('he-happy-v6-ok')).toContainText('接続 2 本');
  await expect(page.getByTestId('he-delay')).toBeDisabled();

  await toggle.click();
  await expect(page.getByTestId('rulebreak-happy-eyeballs-result')).toHaveCount(0);
  await expect(page.getByTestId('he-happy-v6-ok')).toHaveAttribute('data-attempts', '1');
  await expect(page.getByTestId('he-happy-v6-broken')).toHaveAttribute('data-ms', '280');
  await expect(page.getByTestId('he-table-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('he-happy-v6-ok')).not.toContainText('接続');
  await expect(page.getByTestId('he-delay')).toBeEnabled();
});
