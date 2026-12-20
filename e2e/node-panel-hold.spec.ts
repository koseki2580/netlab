import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3843 — the multicast lesson's device panel keeps SW1's snooping entry back
 * while the IGMP report that teaches it is on its way (REQ-781, REQ-782).
 */
const NODE = '[data-id="switch-1"] [data-testid="topology-node"]';

test.use({ viewportPreset: 'desktop', appLocale: 'en' });

test('TC-3843: SW1’s panel shows the new group only once the report has got to SW1', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/multicast');
  await page.locator(NODE).click();
  // The device panel's ARP / Services tab.
  await page.locator('[data-netlab-dp-tab="arp"]').click();
  // The panel is the close button's header's parent.
  const panel = page.getByTestId(SEL.nodeDetail.closePanel).locator('xpath=../..');
  await expect(panel).toContainText('MULTICAST SNOOPING (IGMP)');
  await expect(panel).not.toContainText('vlan=10');

  await page.getByTestId(SEL.multicast.membership('a')).click();
  const held = page.getByTestId('node-panel-held');
  await expect(held).toBeVisible();
  await expect(held).toContainText('SW1');
  await expect(panel).not.toContainText('vlan=10');

  await expect(held).toHaveCount(0, { timeout: 15_000 });
  await expect(panel).toContainText(/vlan=10\s*01:00:5e:01:02:03/);
});
