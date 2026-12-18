import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-399, REQ-724 — DHCP relay: predict, send, then read each hop; every configuration asks first (TC-2036, TC-3723). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Guess, send, and wait for the verdict of one predict-and-send card. */
async function ask(page: Page, prefix: string, question: string, option: string) {
  await page.getByTestId(`${prefix}-guess-${question}-${option}`).click();
  await page.getByTestId(`${prefix}-send`).click();
  const verdict = page.getByTestId(`${prefix}-verdict`);
  await expect(verdict).toBeVisible();
  return verdict;
}

test('TC-2036, TC-3723: the server offers from the giaddr pool after the packet stops; each configuration and port asks before it answers', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-relay');
  await expect(page.getByTestId('relay-send')).toBeDisabled();
  await expect(page.getByTestId('relay-trace')).toHaveCount(0);
  await expect(page.getByTestId('relay-asked-hops')).toHaveCount(0);
  await page.getByTestId('relay-guess-offer-first-pool').click();
  await page.getByTestId('relay-send').click();
  // While the DISCOVER and OFFER move, nothing is judged.
  if ((await page.getByTestId('relay-flight-packet').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('relay-verdict')).toHaveCount(0);
    await expect(page.getByTestId('relay-asked-hops')).toHaveCount(0);
  }
  const verdict = page.getByTestId('relay-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'false');
  await expect(verdict).toContainText('10.0.20.100');
  await expect(verdict).toContainText('giaddr');
  await expect(page.getByTestId('relay-flight-packet')).toHaveAttribute('data-at', 'pc');

  const toServer = page.getByTestId('relay-asked-hops-relay-to-server');
  await expect(toServer).toHaveAttribute('data-dst', '10.0.100.5');
  await expect(toServer).toHaveAttribute('data-giaddr', '10.0.20.1');
  await expect(toServer).toHaveAttribute('data-hops', '1');
  await expect(page.getByTestId('relay-asked-hops-client-to-relay')).toHaveAttribute(
    'data-dst',
    '255.255.255.255',
  );
  await expect(page.getByTestId('relay-asked-hops-server-to-relay')).toHaveAttribute(
    'data-dst',
    '10.0.20.1',
  );

  // A configuration tab asks first: no hop table, no outcome until the send stops.
  await page.getByTestId('relay-scenario-vlan10-only').click();
  await expect(page.getByTestId('relay-outcome')).toHaveCount(0);
  await expect(page.getByTestId('relay-hops')).toHaveCount(0);
  const scenario = await ask(page, 'relay-scenario', 'end', 'router');
  await expect(scenario).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-helper');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-packets', '1');
  await expect(page.getByTestId('relay-scenario-flight-packet')).toHaveAttribute(
    'data-at',
    'router',
  );

  await page.getByTestId('relay-scenario-no-pool').click();
  await expect(page.getByTestId('relay-outcome')).toHaveCount(0);
  await ask(page, 'relay-scenario', 'end', 'pc');
  await expect(page.getByTestId('relay-scenario-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-pool');
  await expect(page.getByTestId('relay-hops-relay-to-server')).toHaveAttribute(
    'data-giaddr',
    '10.0.30.1',
  );

  // Option 82: the port is chosen, then predicted, then sent.
  await expect(page.getByTestId('relay-port-result')).toHaveCount(0);
  await page.getByTestId('relay-port-Gi1-0-7').click();
  await ask(page, 'relay-port', 'offer', 'circuit-id');
  await expect(page.getByTestId('relay-port-verdict')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('relay-port-result')).toHaveAttribute('data-offered', '10.0.20.50');
  await expect(page.getByTestId('relay-port-result')).toHaveAttribute(
    'data-selected-by',
    'circuit-id',
  );
  await page.getByTestId('relay-port-Gi1-0-5').click();
  await expect(page.getByTestId('relay-port-result')).toHaveCount(0);
  await ask(page, 'relay-port', 'offer', 'circuit-id');
  await expect(page.getByTestId('relay-port-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('relay-port-result')).toHaveAttribute(
    'data-offered',
    '10.0.20.100',
  );
});

test('TC-2971: after the first verdict, the VLAN 30 client reaches the first challenge once its DISCOVER has been sent', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-relay');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await ask(page, 'relay', 'offer', 'giaddr');

  const first = page.getByTestId('challenge-silent-server');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-silent-server-hint')).toHaveCount(0);
  await page.getByTestId('challenge-silent-server-hint-button').click();
  await expect(page.getByTestId('challenge-silent-server-hint')).toBeVisible();

  // Near miss: with no relay the DISCOVER stops at the router.
  await page.getByTestId('relay-scenario-no-relay').click();
  await ask(page, 'relay-scenario', 'end', 'router');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-packets', '1');
  await expect(first).toHaveAttribute('data-reached', 'false');

  // Choosing the tab alone does not reach it: the DISCOVER must be sent.
  await page.getByTestId('relay-scenario-no-pool').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await ask(page, 'relay-scenario', 'end', 'server');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-pool');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-silent-server-why')).toBeVisible();
  await expect(page.getByTestId('challenge-silent-server-why')).toContainText('10.0.30.1');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3006: with giaddr left 0.0.0.0, the relayed DISCOVER gets no OFFER, and restoring brings the learner’s configuration back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcp-relay');
  await ask(page, 'relay', 'offer', 'giaddr');
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('relay-scenario-vlan10-only').click();
  await ask(page, 'relay-scenario', 'end', 'router');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-helper');
  const id = 'rulebreak-dhcp-relay-giaddr';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-same`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('10.0.20.100 を提示');
  await expect(page.getByTestId(`${id}-without`)).toContainText('10.0.100.0/24');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('2 つのプール');
  // The view the rule changes: the hop table, labelled, with giaddr 0.0.0.0 and no OFFER.
  await expect(page.getByTestId('relay-trace')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('relay-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('relay-rule-off')).toContainText('パケットは 2 つ');
  await expect(page.getByTestId('relay-hops-relay-to-server')).toHaveAttribute(
    'data-giaddr',
    '0.0.0.0',
  );
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-pool');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-packets', '2');
  await expect(page.getByTestId('relay-outcome')).toContainText('10.0.100.0/24');
  await expect(page.getByTestId('relay-scenario-working')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('relay-scenario-no-pool')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('relay-trace')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('relay-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('relay-scenario-vlan10-only')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Restored, the configuration asks again before it answers.
  await expect(page.getByTestId('relay-outcome')).toHaveCount(0);
  await ask(page, 'relay-scenario', 'end', 'router');
  await expect(page.getByTestId('relay-outcome')).toHaveAttribute('data-outcome', 'no-helper');
});
