import { expect, test } from './fixtures/harness';

/** REQ-389 — Network operations: predict the first event from unsynced logs, then compare NTP and SNMP (TC-1935). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1935: a wrong prediction is marked, NTP restores the true order, and a poll misses a short flap', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/net-ops');
  await expect(page.getByTestId('ops-log')).toContainText('<189>1');
  await expect(page.getByTestId('ops-reveal-button')).toBeDisabled();
  // The clocks' errors and the true order stay hidden until a prediction is revealed.
  await expect(page.getByTestId('ops-timeline')).toHaveCount(0);
  await page.getByTestId('ops-guess-router').click();
  await page.getByTestId('ops-reveal-button').click();
  await expect(page.getByTestId('ops-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ops-reveal')).toHaveAttribute('data-first', 'switch');
  // Without NTP the router sorts first and the switch last.
  await expect(page.getByTestId('ops-row-0')).toHaveAttribute('data-device', 'router');
  await expect(page.getByTestId('ops-row-3')).toHaveAttribute('data-device', 'switch');
  // With NTP the switch, which started it, sorts first.
  await page.getByTestId('ops-mode-ntp').click();
  await expect(page.getByTestId('ops-row-0')).toHaveAttribute('data-device', 'switch');
  await expect(page.getByTestId('ops-row-3')).toHaveAttribute('data-device', 'server');
  await expect(page.getByTestId('ops-pri-switch')).toHaveAttribute('data-pri', '187');
  await expect(page.getByTestId('ops-pri-firewall')).toHaveAttribute('data-pri', '164');
  // A 40 s flap is missed by the 5-minute poll; the trap reports it at once.
  await page.getByTestId('ops-snmp-guess-trap').click();
  await page.getByTestId('ops-snmp-reveal-button').click();
  await expect(page.getByTestId('ops-snmp-reveal')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('ops-poll')).toHaveAttribute('data-learns', 'never');
  await expect(page.getByTestId('ops-trap')).toHaveAttribute('data-learns', '0');
  // A longer outage is still down at the next poll, 60 s in.
  await page.getByTestId('ops-flap').fill('120');
  await expect(page.getByTestId('ops-poll')).toHaveAttribute('data-learns', '60');
});

test('TC-3125: after the reveal, a 70-second outage reaches the first challenge after an estimate', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/net-ops');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('ops-guess-switch').click();
  await page.getByTestId('ops-reveal-button').click();
  const first = page.getByTestId('challenge-poll-sees-flap');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-poll-sees-flap-hint')).toHaveCount(0);
  await page.getByTestId('challenge-poll-sees-flap-hint-button').click();
  await expect(page.getByTestId('challenge-poll-sees-flap-hint')).toBeVisible();
  await page.getByTestId('challenge-poll-sees-flap-estimate-input').fill('300');
  await page.getByTestId('challenge-poll-sees-flap-estimate-set').click();
  await page.getByTestId('ops-snmp-guess-neither').click();
  await page.getByTestId('ops-snmp-reveal-button').click();
  await page.getByTestId('ops-flap').fill('70');
  await expect(page.getByTestId('ops-poll')).toHaveAttribute('data-learns', '60');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-poll-sees-flap-why')).toBeVisible();
  await expect(page.getByTestId('challenge-poll-sees-flap-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  // The NTP toggles act per device: the switch, router and firewall give the true order.
  for (const device of ['switch', 'router', 'firewall']) {
    await page.getByTestId(`ops-ntp-${device}`).click();
  }
  await expect(page.getByTestId('ops-row-0')).toHaveAttribute('data-device', 'switch');
  await expect(page.getByTestId('ops-row-3')).toHaveAttribute('data-device', 'server');
});

test('TC-3756: the poll-versus-trap table and slider stay hidden until the learner predicts which one learns of the 40 s outage', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/net-ops');
  await page.getByTestId('ops-guess-switch').click();
  await page.getByTestId('ops-reveal-button').click();
  await expect(page.getByTestId('ops-snmp')).toBeVisible();
  await expect(page.getByTestId('ops-poll')).toHaveCount(0);
  await expect(page.getByTestId('ops-trap')).toHaveCount(0);
  await expect(page.getByTestId('ops-flap')).toHaveCount(0);
  await expect(page.getByTestId('ops-snmp-reveal-button')).toBeDisabled();
  await page.getByTestId('ops-snmp-guess-both').click();
  await page.getByTestId('ops-snmp-reveal-button').click();
  await expect(page.getByTestId('ops-snmp-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ops-snmp-reveal')).toHaveAttribute('data-truth', 'trap');
  await expect(page.getByTestId('ops-poll')).toHaveAttribute('data-learns', 'never');
  await expect(page.getByTestId('ops-trap')).toHaveAttribute('data-learns', '0');
});
