import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-403 — IPv6 Neighbor Discovery: predict NUD for a vanished neighbour, then SLAAC and DAD (TC-2079). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Move the NUD slider to its last event, where the outcome shows (REQ-500). */
async function toLastEvent(page: Page) {
  const slider = page.getByTestId('nd-step');
  await slider.fill((await slider.getAttribute('max')) ?? '0');
}

test('TC-2079: a stale entry for a vanished neighbour is probed three times and deleted at 48 s; SLAAC follows the MAC; DAD is answered by node C only for the MAC that builds C’s address', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await expect(page.getByTestId('nd-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('nd-timeline')).toHaveCount(0);
  await page.getByTestId('nd-guess-drop-now').click();
  await page.getByTestId('nd-reveal-button').click();
  await expect(page.getByTestId('nd-reveal')).toHaveAttribute('data-right', 'false');

  // REQ-500: the outcome shows once the slider reaches the last event.
  await toLastEvent(page);
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-state', 'NONE');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '48000');
  await page.getByTestId('nd-step').fill('4');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-state', 'DELAY');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '40000');
  await page.getByTestId('nd-scenario-stays').click();
  await toLastEvent(page);
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-state', 'STALE');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '75000');

  await expect(page.getByTestId('nd-slaac')).toHaveAttribute(
    'data-address',
    '2001:db8:1:0:21a:2bff:fe3c:4d5e',
  );
  await expect(page.getByTestId('nd-dad-destination')).toHaveText('ff02::1:ff3c:4d5e');
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-state', 'preferred');
  // REQ-535: node C holds the address 3c:22:fb:7a:01:9c builds, so it answers the probe.
  await page.getByTestId('nd-mac-3c22fb7a019c').click();
  await expect(page.getByTestId('nd-dad-step-1')).toContainText('ノード C');
  await expect(page.getByTestId('nd-dad')).toHaveAttribute('data-usable', 'false');
  await page.getByTestId('nd-mac-02005e100001').click();
  await expect(page.getByTestId('nd-slaac')).toHaveAttribute(
    'data-address',
    '2001:db8:1::5eff:fe10:1',
  );
});

test('TC-2975: after the reveal and an estimate, stepping to the deletion at 48 s reaches the first challenge; the last probe at 47 s does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('nd-guess-probe-later').click();
  await page.getByTestId('nd-reveal-button').click();

  const first = page.getByTestId('challenge-when-given-up');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-when-given-up-hint')).toHaveCount(0);
  await page.getByTestId('challenge-when-given-up-hint-button').click();
  await expect(page.getByTestId('challenge-when-given-up-hint')).toBeVisible();
  await page.getByTestId('challenge-when-given-up-estimate-input').fill('35');
  await page.getByTestId('challenge-when-given-up-estimate-set').click();

  // Near miss: the third unicast probe, one second before the entry goes.
  await page.getByTestId('nd-step').fill('8');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '47000');
  await expect(first).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('nd-step').fill('9');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-state', 'NONE');
  await expect(page.getByTestId('nd-state')).toHaveAttribute('data-at', '48000');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-when-given-up-why')).toBeVisible();
  await expect(page.getByTestId('challenge-when-given-up-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3005: with NUD off, the entry for vanished B stays STALE with no probe, and restoring brings the learner’s story back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await page.getByTestId('nd-guess-probe-later').click();
  await page.getByTestId('nd-reveal-button').click();
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('nd-scenario-stays').click();
  await toLastEvent(page);
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '75000');
  const id = 'rulebreak-ipv6-nd-nud';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-deleted`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('48 秒');
  await expect(page.getByTestId(`${id}-without`)).toContainText('80 秒');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('Solicitation 3 回');
  // The view the rule changes: the timeline, labelled, ending STALE with no probe.
  await expect(page.getByTestId('nd-timeline')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('nd-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('nd-rule-off')).toContainText('確認は 0 回');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-state', 'STALE');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '40000');
  await expect(page.getByTestId('nd-final')).toContainText('80 秒でも STALE');
  await expect(page.getByTestId('nd-scenario-gone')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('nd-scenario-stays')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('nd-timeline')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('nd-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('nd-scenario-stays')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('nd-final')).toHaveAttribute('data-at', '75000');
});
