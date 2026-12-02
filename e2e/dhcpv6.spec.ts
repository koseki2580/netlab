import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('DHCPv6 SLAAC demo switches M/O flag behavior', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/dhcpv6');

  await expect(page.getByTestId(SEL.demo.slaacMode)).toContainText('DHCPv6 address');
  await expect(page.getByTestId(SEL.demo.hostDns)).toContainText('2001:db8::53');

  await page.getByTestId(SEL.demo.dhcpv6FlagM0O1).click();
  await expect(page.getByTestId(SEL.demo.slaacMode)).toContainText(
    'SLAAC + stateless DHCPv6 (DNS only)',
  );
  await expect(page.getByTestId(SEL.demo.hostDns)).toContainText('2001:db8::53');

  await page.getByTestId(SEL.demo.dhcpv6FlagM0O0).click();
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
  await expect(page.getByTestId('host-dns')).toContainText('2001:db8::53');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-dns-without-lease-why')).toBeVisible();
  await expect(page.getByTestId('challenge-dns-without-lease-why')).toContainText(
    '2001:db8:30::ff:fe00:a',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
