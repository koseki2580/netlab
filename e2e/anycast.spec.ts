import { expect, test } from './fixtures/harness';

/** REQ-398 — anycast: predict the site, withdraw one, compare with DNS steering (TC-2027, TC-2028). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2027: the Singapore user reaches Frankfurt, not the nearer Tokyo, and moves to Tokyo when Frankfurt withdraws', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/anycast');
  await expect(page.getByTestId('any-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('any-withdraw')).toHaveCount(0);
  await page.getByTestId('any-guess-tyo').click();
  await page.getByTestId('any-reveal-button').click();
  const reveal = page.getByTestId('any-reveal');
  await expect(reveal).toHaveAttribute('data-right', 'false');
  await expect(reveal).toHaveAttribute('data-site', 'site-fra');
  await expect(reveal).toHaveAttribute('data-rtt', '162');
  await expect(page.getByTestId('any-row-isp-osaka')).toHaveAttribute('data-site', 'site-tyo');
  await page.getByTestId('any-down-site-fra').click();
  await expect(page.getByTestId('any-row-isp-sg')).toHaveAttribute('data-site', 'site-tyo');
  await expect(page.getByTestId('any-row-isp-sg')).toHaveAttribute('data-rtt', '74');
  await expect(page.getByTestId('any-row-isp-london')).toHaveAttribute('data-site', 'site-nyc');
  await expect(page.getByTestId('any-row-isp-london')).toHaveAttribute('data-rtt', '102');
});

test('TC-2028: DNS steering through a London resolver sends Osaka to Frankfurt; ECS sends it to Tokyo', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/anycast');
  await page.getByTestId('any-guess-fra').click();
  await page.getByTestId('any-reveal-button').click();
  await expect(page.getByTestId('any-reveal')).toHaveAttribute('data-right', 'true');
  const osaka = page.getByTestId('any-dns-isp-osaka');
  await expect(osaka).toHaveAttribute('data-server', 'site-fra');
  await expect(osaka).toHaveAttribute('data-rtt', '252');
  await expect(page.getByTestId('any-dns-isp-chicago')).toHaveAttribute('data-rtt', '106');
  await page.getByTestId('any-resolver-public-london-ecs').click();
  await expect(osaka).toHaveAttribute('data-server', 'site-tyo');
  await expect(osaka).toHaveAttribute('data-rtt', '12');
});

test('TC-2681: after the reveal, withdrawing Frankfurt reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/anycast');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('any-guess-fra').click();
  await page.getByTestId('any-reveal-button').click();
  const first = page.getByTestId('challenge-singapore-near');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-singapore-near-hint')).toHaveCount(0);
  await page.getByTestId('challenge-singapore-near-hint-button').click();
  await expect(page.getByTestId('challenge-singapore-near-hint')).toBeVisible();
  await page.getByTestId('any-down-site-fra').click();
  await expect(page.getByTestId('any-row-isp-sg')).toHaveAttribute('data-rtt', '74');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-singapore-near-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2936: when Frankfurt’s servers fail but it keeps announcing, Singapore and London get no answer; restoring brings back the learner’s withdrawal', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/anycast');
  await page.getByTestId('any-guess-fra').click();
  await page.getByTestId('any-reveal-button').click();
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('any-down-site-nyc').click();
  const id = 'rulebreak-anycast-withdraw';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-fail-over`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('シンガポールは東京へ（162 → 74 ms）');
  await expect(page.getByTestId(`${id}-with`)).toContainText(
    'ロンドンはニューヨークへ（18 → 102 ms）',
  );
  await expect(page.getByTestId(`${id}-without`)).toContainText(
    '4 人のうち 2 人（シンガポールとロンドン）',
  );
  await expect(page.getByTestId(`${id}-protects`)).toContainText('RFC 4786');
  // The table the rule changes: both still routed to Frankfurt, with no answer, labelled.
  await expect(page.getByTestId('any-rule-off')).toContainText('規則なし');
  const sg = page.getByTestId('any-row-isp-sg');
  await expect(sg).toHaveAttribute('data-site', 'site-fra');
  await expect(sg).toHaveAttribute('data-answered', 'false');
  await expect(sg).toContainText('応答なし');
  await expect(page.getByTestId('any-row-isp-london')).toHaveAttribute('data-answered', 'false');
  await expect(page.getByTestId('any-row-isp-osaka')).toHaveAttribute('data-answered', 'true');
  await expect(page.getByTestId('any-shift')).toHaveText('4 人のうち 2 人が応答を得られません。');
  await expect(page.getByTestId('any-down-site-fra')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('any-withdraw-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('any-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('any-down-site-nyc')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('any-row-isp-chicago')).not.toHaveAttribute(
    'data-site',
    'site-nyc',
  );
  await expect(page.getByTestId('any-row-isp-sg')).toHaveAttribute('data-answered', 'true');
});
