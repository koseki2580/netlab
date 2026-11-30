import { expect, test } from './fixtures/harness';

/** REQ-432 — iBGP scaling and route reflectors: count the mesh, then follow a reflected route (TC-2437, TC-2438). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2437: 10 routers need 45 sessions in a full mesh, 9 with one RR, 17 with two, and the counts follow n', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/route-reflector');
  await expect(page.getByTestId('rr-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('rr-counts')).toHaveCount(0);
  await page.getByTestId('rr-guess-ordered').click();
  await page.getByTestId('rr-reveal-button').click();
  await expect(page.getByTestId('rr-reveal')).toHaveAttribute('data-right', 'false');
  const count = page.getByTestId('rr-count');
  await expect(count).toHaveAttribute('data-full', '45');
  await expect(count).toHaveAttribute('data-one', '9');
  await expect(count).toHaveAttribute('data-two', '17');
  await page.getByTestId('rr-n').fill('50');
  await expect(count).toHaveAttribute('data-full', '1225');
  await expect(count).toHaveAttribute('data-one', '49');
});

test('TC-2438: C hears A’s route only through a reflector, and the loop checks drop the reflections that come back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/route-reflector');
  await page.getByTestId('rr-guess-pairs').click();
  await page.getByTestId('rr-reveal-button').click();
  await expect(page.getByTestId('rr-prop-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('rr-prop')).toHaveCount(0);
  await page.getByTestId('rr-prop-guess-both').click();
  await page.getByTestId('rr-prop-reveal-button').click();
  await expect(page.getByTestId('rr-prop-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('rr-c-result')).toHaveAttribute('data-reaches', 'true');
  await page.getByTestId('rr-scenario-plain').click();
  await expect(page.getByTestId('rr-c-result')).toHaveAttribute('data-reaches', 'false');
  await page.getByTestId('rr-scenario-two-rr-same').click();
  await expect(page.locator('[data-verdict="cluster-list"]')).toHaveCount(2);
  await page.getByTestId('rr-scenario-two-rr-split').click();
  await expect(page.locator('[data-to="A"][data-verdict="originator-id"]')).toHaveCount(2);
});

test('TC-2649, TC-2725, TC-2819: after an estimate, the smallest AS whose full mesh needs more than 100 sessions is reached by moving the router count', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/route-reflector');
  await page.getByTestId('rr-guess-pairs').click();
  await page.getByTestId('rr-reveal-button').click();
  await page.getByTestId('rr-prop-guess-rr-only').click();
  await page.getByTestId('rr-prop-reveal-button').click();
  const challenge = page.getByTestId('challenge-mesh-over-100');
  await expect(challenge).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-mesh-over-100-hint')).toHaveCount(0);
  await page.getByTestId('challenge-mesh-over-100-hint-button').click();
  await expect(page.getByTestId('challenge-mesh-over-100-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-mesh-over-100-estimate-question')).toHaveText(
    'まず予想：フルメッシュの iBGP セッションが 100 を超える、いちばん少ないルータ台数は何台？',
  );
  await page.getByTestId('challenge-mesh-over-100-estimate-input').fill('11');
  await page.getByTestId('challenge-mesh-over-100-estimate-set').click();
  await page.getByTestId('rr-n').fill('15');
  await expect(challenge).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-mesh-over-100-why')).toBeVisible();
  await expect(page.getByTestId('challenge-mesh-over-100-estimate-result')).toBeVisible();
  // 11 is low: the low explanation (14 routers still have 91 sessions) is the one shown.
  await expect(page.getByTestId('challenge-mesh-over-100-estimate-result')).toContainText(
    '14 台は 91 本で、まだ 100 を超えません',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2702: with neither A nor C a client of B, C never hears the route and the client challenge is reached', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/route-reflector');
  await page.getByTestId('rr-guess-pairs').click();
  await page.getByTestId('rr-reveal-button').click();
  await page.getByTestId('rr-prop-guess-rr-only').click();
  await page.getByTestId('rr-prop-reveal-button').click();
  const challenge = page.getByTestId('challenge-non-client-stops');
  await expect(challenge).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('rr-client-A').click();
  await expect(page.getByTestId('rr-client-A')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('rr-c-result')).toHaveAttribute('data-reaches', 'true');
  await page.getByTestId('rr-client-C').click();
  await expect(page.getByTestId('rr-c-result')).toHaveAttribute('data-reaches', 'false');
  await expect(challenge).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-non-client-stops-why')).toBeVisible();
});

test('TC-2780, TC-2815: with the loop checks off, two RRs sharing a cluster send A its own route back, A’s router ID is shown beside ORIGINATOR_ID, and restoring them returns the learner’s design', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/route-reflector');
  await page.getByTestId('rr-guess-pairs').click();
  await page.getByTestId('rr-reveal-button').click();
  await page.getByTestId('rr-prop-guess-rr-only').click();
  await page.getByTestId('rr-prop-reveal-button').click();
  // The learner's own design before the rule is broken.
  await page.getByTestId('rr-scenario-plain').click();
  const id = 'rulebreak-route-reflector-loop-checks';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await expect(page.getByTestId(`${id}-result`)).toHaveCount(0);
  await page.getByTestId(`${id}-guess-c-loses`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('6 回');
  await expect(page.getByTestId(`${id}-without`)).toContainText('10 回');
  await expect(page.getByTestId(`${id}-without`)).toContainText('2 本');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('4 回');
  const result = page.getByTestId('rr-c-result');
  await expect(result).toHaveAttribute('data-scenario', 'two-rr-same');
  await expect(result).toHaveAttribute('data-updates', '10');
  await expect(page.locator('[data-to="A"][data-verdict="accepted"]')).toHaveCount(2);
  // A's router ID beside ORIGINATOR_ID: the copies A accepts carry its own ID.
  await expect(page.getByTestId('rr-rule-off')).toContainText('規則なし');
  await expect(page.locator('[data-to="A"][data-verdict="accepted"]').first()).toContainText(
    '10.0.0.1 ＝自分（確認なし）',
  );
  await expect(page.getByTestId('rr-scenario-plain')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('rr-prop')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveCount(0);
  await expect(page.getByTestId('rr-rule-off')).toHaveCount(0);
  await expect(result).toHaveAttribute('data-scenario', 'plain');
  await page.getByTestId('rr-scenario-two-rr-same').click();
  await expect(result).toHaveAttribute('data-updates', '6');
  await expect(page.locator('[data-verdict="cluster-list"]')).toHaveCount(2);
});
