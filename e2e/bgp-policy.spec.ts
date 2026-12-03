import { expect, test } from './fixtures/harness';

/** REQ-396 — BGP best path and communities: predict, step through, change attributes, tag a route (TC-2009). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2009: ISP-B wins at eBGP over iBGP, a lower MED from ISP-A changes only the deciding step, and NO_EXPORT stops at the AS edge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-policy');
  await expect(page.getByTestId('bgp-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('bgp-trace')).toHaveCount(0);
  await page.getByTestId('bgp-guess-ibgp').click();
  await page.getByTestId('bgp-reveal-button').click();
  const reveal = page.getByTestId('bgp-reveal');
  await expect(reveal).toHaveAttribute('data-right', 'false');
  await expect(reveal).toHaveAttribute('data-winner', 'isp-b');
  await expect(reveal).toHaveAttribute('data-step', 'ebgp');
  await expect(page.getByTestId('bgp-trace-med')).toHaveAttribute('data-removed', 'isp-a');

  await expect(page.getByTestId('bgp-med-reveal-button')).toBeDisabled();
  await page.getByTestId('bgp-guess-med-isp-a').click();
  await page.getByTestId('bgp-med-reveal-button').click();
  const medReveal = page.getByTestId('bgp-med-reveal');
  await expect(medReveal).toHaveAttribute('data-right', 'false');
  await expect(medReveal).toHaveAttribute('data-winner', 'isp-b');
  await expect(medReveal).toHaveAttribute('data-step', 'router-id');

  const result = page.getByTestId('bgp-explore-result');
  await expect(result).toHaveAttribute('data-winner', 'isp-b');
  await page.getByTestId('bgp-always-compare-med').check();
  await expect(result).toHaveAttribute('data-winner', 'isp-a');
  await expect(result).toHaveAttribute('data-step', 'med');
  await page.getByTestId('bgp-ibgp-local-pref').fill('150');
  await expect(result).toHaveAttribute('data-winner', 'ibgp');
  await expect(result).toHaveAttribute('data-step', 'local-pref');
});

test('TC-2009: communities decide which routers keep the route and what LOCAL_PREF it gets', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-policy');
  await expect(page.getByTestId('bgp-spread-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('bgp-communities')).toHaveCount(0);
  await page.getByTestId('bgp-guess-spread-everyone').click();
  await page.getByTestId('bgp-spread-reveal-button').click();
  await expect(page.getByTestId('bgp-spread-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('bgp-router-e2')).toHaveAttribute('data-holds', 'true');
  await expect(page.getByTestId('bgp-router-peer')).toHaveAttribute('data-holds', 'false');
  await page.getByTestId('bgp-community-no-advertise').click();
  await expect(page.getByTestId('bgp-router-e1')).toHaveAttribute('data-holds', 'true');
  await expect(page.getByTestId('bgp-router-c1')).toHaveAttribute('data-holds', 'false');
  await page.getByTestId('bgp-community-lp-80').click();
  await expect(page.getByTestId('bgp-router-c1')).toHaveAttribute('data-local-pref', '80');
  await expect(page.getByTestId('bgp-router-peer')).toHaveAttribute('data-local-pref', '100');
});

test('TC-2965: after the MED reveal, always-compare-med with ISP-A MED 20 reaches the first challenge and MED 20 alone does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-policy');
  await page.getByTestId('bgp-guess-isp-b').click();
  await page.getByTestId('bgp-reveal-button').click();
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('bgp-guess-med-isp-a').click();
  await page.getByTestId('bgp-med-reveal-button').click();
  const first = page.getByTestId('challenge-isp-a-highest-med');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-isp-a-highest-med-hint')).toHaveCount(0);
  await page.getByTestId('challenge-isp-a-highest-med-hint-button').click();
  await expect(page.getByTestId('challenge-isp-a-highest-med-hint')).toBeVisible();
  await page.getByTestId('challenge-isp-a-highest-med-estimate-input').fill('20');
  await page.getByTestId('challenge-isp-a-highest-med-estimate-set').click();
  await page.getByTestId('bgp-isp-a-med').fill('20');
  const result = page.getByTestId('bgp-explore-result');
  await expect(result).toHaveAttribute('data-winner', 'isp-b');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('bgp-always-compare-med').check();
  await expect(result).toHaveAttribute('data-winner', 'isp-a');
  await expect(result).toHaveAttribute('data-step', 'ebgp');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-isp-a-highest-med-why')).toBeVisible();
  await expect(page.getByTestId('challenge-isp-a-highest-med-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2996: with NO_EXPORT ignored E2 sends the route to AS65002; restoring brings back the learner’s community', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-policy');
  await page.getByTestId('bgp-guess-spread-everyone').click();
  await page.getByTestId('bgp-spread-reveal-button').click();
  // The learner's own community, which comes back after the rule is restored.
  await page.getByTestId('bgp-community-lp-80').click();
  const id = 'rulebreak-bgp-no-export';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-nothing`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('3 台（E1、C1、E2）');
  await expect(page.getByTestId(`${id}-without`)).toContainText('4 台（E1、C1、E2、AS65002）');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('AS 1 つ');
  // The view the rule changes: NO_EXPORT shown, AS65002 holds the route, labelled.
  await expect(page.getByTestId('bgp-communities')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('bgp-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('bgp-router-peer')).toHaveAttribute('data-holds', 'true');
  await expect(page.getByTestId('bgp-community-caption')).toContainText('全部で 4 台');
  await expect(page.getByTestId('bgp-community-no-export')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByTestId('bgp-community-none')).toBeDisabled();
  await expect(page.getByTestId('bgp-community-lp-80')).toBeDisabled();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('bgp-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('bgp-community-lp-80')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('bgp-router-peer')).toHaveAttribute('data-local-pref', '100');
});
