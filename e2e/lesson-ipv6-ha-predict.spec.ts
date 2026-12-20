/**
 * The gateway HA, DHCPv6, IPv6 routing and segment routing lessons ask first,
 * and no lesson here shows an outcome while its packet moves (REQ-643 to REQ-648).
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

test.use({ appLocale: 'en', viewportPreset: 'desktop' });

const ARRIVES = { timeout: 20_000 };
const moving = (page: Page) =>
  page.locator('[data-testid="canvas-packet"][data-moving="true"]').first();

test('TC-3547: R2 answers only after its Master Down timer, and R1 takes the gateway back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ha');
  await expect(page.getByTestId('ha-send')).toBeDisabled();
  await expect(page.getByTestId('ha-fail-gateway')).toHaveCount(0);
  await page.getByTestId('ha-guess-gap-one').click();
  await page.getByTestId('ha-send').click();
  await expect(page.getByTestId('ha-gateway')).toContainText('Nobody answers');
  await expect(page.getByTestId('vrrp-master')).toContainText('none');
  await expect(page.getByTestId('ha-verdict')).toHaveCount(0);
  await expect(page.getByTestId('ha-verdict')).toContainText('3.57 s', ARRIVES);
  await expect(page.getByTestId('ha-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('ha-guess-gap-three')).toContainText('✓');
  await expect(page.getByTestId('vrrp-master')).toContainText('R2');

  await page.getByTestId('ha-fail-gateway').click();
  await expect(page.getByTestId('ha-gateway')).toContainText('R2 answers');
  await expect(page.getByTestId('ha-verdict')).toContainText('3.41 s', ARRIVES);
  await expect(page.getByTestId('vrrp-master')).toContainText('R1');
});

test('TC-3549: DHCPv6 shows the host’s address and the messages once it is connected', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dhcpv6');
  await page.getByTestId('dhcpv6-flag-m0-o1').click();
  for (const id of ['slaac-mode', 'host-ipv6', 'host-dns', 'dhcpv6-messages']) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
  await expect(page.getByTestId('topology-node-ipv6')).toContainText(['fe80::ff:fe00:a']);
  await page.getByTestId('dhcpv6-guess-address-dhcp').click();
  await page.getByTestId('dhcpv6-guess-dns-dhcp').click();
  await page.getByTestId('dhcpv6-send').click();
  await expect(page.getByTestId('dhcpv6-messages').getByRole('listitem')).toContainText([
    'Router Solicitation → ff02::2',
    'Router Advertisement → ff02::1',
    'Information-request → ff02::1:2',
    'Reply → fe80::ff:fe00:a',
  ]);
  await expect(page.getByTestId('dhcpv6-guess-address-self')).toContainText('✓');
  await expect(page.getByTestId('dhcpv6-guess-address-dhcp')).toContainText('✗');
  await expect(page.getByTestId('dhcpv6-verdict')).toContainText('2001:db8::53');
  await expect(page.getByTestId('topology-node-ipv6')).toContainText(['2001:db8:30::ff:fe00:a']);
});

test('TC-3551: IPv6 routing asks what is left before a link can fail', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-routing');
  await expect(page.getByTestId('ospfv3-link-fail')).toBeDisabled();
  await expect(page.getByTestId('ospfv3-link-fail-r1r3')).toBeDisabled();
  await page.getByTestId('ipv6-routing-guess-left-both').click();
  await page.getByTestId('ipv6-routing-send').click();
  await expect(page.getByTestId('ipv6-routing-guess-left-both')).toContainText('✗');
  await expect(page.getByTestId('ipv6-routing-guess-left-ospf-only')).toContainText('✓');
  await expect(page.getByTestId('ipv6-routing-verdict')).toContainText('The session ended');
  await expect(page.getByTestId('mp-bgp-route')).toContainText('No MP-BGP route');
  await expect(page.getByTestId('ospfv3-link-fail-r1r3')).toBeEnabled();
});

test.describe('TC-3553: no outcome shows while the packet moves', () => {
  test('segment routing gives the costs, not the path', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/segment-routing');
    await expect(page.getByTestId('sr-costs')).toContainText('R3–R4 20');
    await expect(page.getByTestId('sr-run-shortest')).not.toContainText('goes via R2');
    await page.getByTestId('sr-guess-shortest-R1R2R4').click();
    await page.getByTestId('sr-send-shortest').click();
    await expect(moving(page)).toBeVisible();
    await expect(page.getByTestId('sr-result-shortest')).toHaveCount(0);
    await expect(page.getByTestId('sr-why-shortest')).toContainText('20 through R2', ARRIVES);
  });

  test('ECMP lists a flow’s way after it has been seen', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/ecmp');
    await page.getByTestId('ecmp-send-single').click();
    await expect(moving(page)).toBeVisible();
    await expect(page.getByTestId('ecmp-single-decisions')).toHaveCount(0);
    // TC-3821: the summary is there while the packet moves, but says in-progress, not how it ended.
    await expect(page.getByTestId('trace-summary')).toContainText('in-progress');
    await expect(page.getByTestId('ecmp-single-decision-1')).toContainText('via', ARRIVES);
    await expect(page.getByTestId('trace-summary')).toContainText('delivered');
  });

  test('IPv6 lists who asked after the echo has been seen', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/ipv6');
    await page.getByTestId('ipv6-send-echo').click();
    await expect(moving(page)).toBeVisible();
    await expect(page.getByTestId('demo-trace-log').first()).not.toContainText('NS →');
    await expect(page.getByTestId('demo-trace-log').first()).toContainText('NS →', ARRIVES);
  });

  test('NAT adds its table row after the packet has been seen', async ({ page, demoPage }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId('nat-send-client-a').click();
    await expect(moving(page)).toBeVisible();
    await expect(page.getByTestId('nat-table-empty')).toBeVisible();
    await expect(page.getByTestId('nat-result')).toHaveCount(0);
    await expect(page.getByTestId('nat-table-row')).toHaveCount(1, ARRIVES);
    await expect(page.getByTestId('nat-result')).toBeVisible();
  });
});

test('TC-3554: the BGP lesson marks a wrong choice ✗ and the right one ✓', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/bgp-policy');
  await page.getByTestId('bgp-guess-isp-a').click();
  await page.getByTestId('bgp-reveal-button').click();
  await expect(page.getByTestId('bgp-reveal')).toHaveAttribute('data-right', 'false');
  const winner = await page.getByTestId('bgp-reveal').getAttribute('data-winner');
  await expect(page.getByTestId('bgp-guess-isp-a')).toHaveText(/^✗ /);
  await expect(page.getByTestId(`bgp-guess-${winner}`)).toHaveText(/^✓ /);
});
