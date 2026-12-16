import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** Predict (right or wrong) and connect the host under the flags chosen. */
async function connect(page: Page) {
  await page.getByTestId('dhcpv6-guess-address-self').click();
  await page.getByTestId('dhcpv6-guess-dns-dhcp').click();
  await page.getByTestId('dhcpv6-send').click();
}

test('DHCPv6 SLAAC demo switches M/O flag behavior', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/dhcpv6');
  await connect(page);

  await expect(page.getByTestId(SEL.demo.slaacMode)).toContainText('DHCPv6 address');
  await expect(page.getByTestId(SEL.demo.hostDns)).toContainText('2001:db8::53');

  await page.getByTestId(SEL.demo.dhcpv6FlagM0O1).click();
  await connect(page);
  await expect(page.getByTestId(SEL.demo.slaacMode)).toContainText(
    'SLAAC + stateless DHCPv6 (DNS only)',
  );
  await expect(page.getByTestId(SEL.demo.hostDns)).toContainText('2001:db8::53');

  await page.getByTestId(SEL.demo.dhcpv6FlagM0O0).click();
  await connect(page);
  await expect(page.getByTestId(SEL.demo.slaacMode)).toContainText('SLAAC only');
  await expect(page.getByTestId(SEL.demo.hostDns)).toContainText('none');
});

test('TC-2973: M=0 O=1 reaches the first challenge: a SLAAC address plus DNS with no DHCPv6 binding', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcpv6');
  const first = page.getByTestId('challenge-dns-without-lease');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-dns-without-lease-hint')).toHaveCount(0);
  await page.getByTestId('challenge-dns-without-lease-hint-button').click();
  await expect(page.getByTestId('challenge-dns-without-lease-hint')).toBeVisible();

  await page.getByTestId('dhcpv6-flag-m0-o1').click();
  await connect(page);
  await expect(page.getByTestId('host-dns')).toContainText('2001:db8::53');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-dns-without-lease-why')).toBeVisible();
  await expect(page.getByTestId('challenge-dns-without-lease-why')).toContainText(
    '2001:db8:30::ff:fe00:a',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3007: a host that never runs DHCPv6 gets no global address and no DNS under M=1 with A=0, and restoring brings the learner’s flags back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcpv6');
  // The lesson's M=1 RA advertises its prefix with A=0, on screen.
  await expect(page.getByTestId('ra-prefix')).toHaveAttribute('data-autonomous', 'false');
  await expect(page.getByTestId('ra-prefix')).toContainText('A=0');
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('dhcpv6-flag-m0-o1').click();
  await connect(page);
  await expect(page.getByTestId('ra-prefix')).toContainText('A=1');
  const id = 'rulebreak-dhcpv6-no-client';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-slaac-address`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('2001:db8:30::102');
  await expect(page.getByTestId(`${id}-without`)).toContainText('2001:db8:30::ff:fe00:a');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('RFC 8106');
  // The view the rule changes: the host's readout, labelled, with M=1 and A=0 and nothing configured.
  await expect(page.getByTestId('dhcpv6-readout')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('dhcpv6-rule-off')).toContainText('Rule off');
  await expect(page.getByTestId('dhcpv6-rule-off')).toContainText('no global address');
  await expect(page.getByTestId('ra-prefix')).toContainText('A=0');
  await expect(page.getByTestId('host-ipv6')).toContainText('unassigned');
  await expect(page.getByTestId('host-dns')).toContainText('none');
  await expect(page.getByTestId('dhcpv6-flag-m1')).toBeDisabled();
  await expect(page.getByTestId('dhcpv6-flag-m0-o1')).toBeDisabled();
  await expect(page.getByTestId('dhcpv6-flag-m0-o0')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('dhcpv6-readout')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('dhcpv6-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('ra-prefix')).toContainText('A=1');
  await expect(page.getByTestId('host-ipv6')).toContainText('2001:db8:30::ff:fe00:a');
  await expect(page.getByTestId('host-dns')).toContainText('2001:db8::53');
});
