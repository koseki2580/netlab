import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** Answer the question (right or wrong), which fails R1–R2. */
async function predictAndFail(page: Page) {
  await page.getByTestId('ipv6-routing-guess-left-ospf-only').click();
  await page.getByTestId('ipv6-routing-send').click();
}

test('IPv6 routing demo shows OSPFv3 ECMP and recomputes after failure', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-routing');

  await expect(page.getByTestId(SEL.demo.ospfv3Ecmp)).toContainText('2 active next hops');
  await expect(page.getByTestId(SEL.demo.mpBgpRoute)).toContainText('2001:db8:2::/64');

  await predictAndFail(page);
  await expect(page.getByTestId(SEL.demo.ospfv3Ecmp)).toContainText('1 active next hop');
});

// TC-240: a failed link takes the session that ran over it down — no route may
// keep a next hop on it.
test('IPv6 routing demo withdraws the MP-BGP route when its link fails', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-routing');
  await expect(page.getByTestId(SEL.demo.mpBgpRoute)).toContainText('via 2001:db8:12::2');

  await predictAndFail(page);
  await expect(page.getByTestId(SEL.demo.mpBgpRoute)).toContainText('No MP-BGP route');
  await expect(page.getByTestId(SEL.demo.r1Ipv6Routes)).not.toContainText('2001:db8:12:');

  await page.getByTestId(SEL.demo.ospfv3LinkFail).click();
  await expect(page.getByTestId(SEL.demo.mpBgpRoute)).toContainText('via 2001:db8:12::2');
});

test('TC-2977: failing R1–R3 reaches the first challenge: one OSPFv3 next hop left and the MP-BGP route kept', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-routing');
  const first = page.getByTestId('challenge-single-path-keeps-bgp');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-single-path-keeps-bgp-hint')).toHaveCount(0);
  await page.getByTestId('challenge-single-path-keeps-bgp-hint-button').click();
  await expect(page.getByTestId('challenge-single-path-keeps-bgp-hint')).toBeVisible();

  await predictAndFail(page);
  await page.getByTestId(SEL.demo.ospfv3LinkFail).click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ospfv3-link-fail-r1r3').click();
  await expect(page.getByTestId('ospfv3-ecmp')).toContainText('1 active next hop');
  await expect(page.getByTestId('mp-bgp-route')).toContainText('via 2001:db8:12::2');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-single-path-keeps-bgp-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
