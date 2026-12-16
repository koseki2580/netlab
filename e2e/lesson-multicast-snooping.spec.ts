import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3524 — the multicast lesson's snooping table is the one the simulator's
 * SW1 holds (REQ-636): the node panel, which reads the engine, lists the port a
 * Report came in on, and drops it after the Leave.
 */
const NODE = '[data-id="switch-1"] [data-testid="topology-node"]';

for (const [locale, heading] of [
  ['en', 'MULTICAST SNOOPING (IGMP)'],
  ['ja', 'マルチキャストの監視 (IGMP スヌーピング)'],
] as const) {
  test.describe(`in ${locale}`, () => {
    test.use({ viewportPreset: 'desktop', appLocale: locale });

    test('TC-3524: SW1’s own panel lists the port the Report came in on', async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto('/networking/multicast');
      const row = page.getByTestId(SEL.multicast.snoopingRow);
      await page.getByTestId(SEL.multicast.membership('a')).click();
      await expect(row).toHaveText('VLAN 10 · 224.1.2.3 (01:00:5e:01:02:03) → fa0/2');

      await page.locator(NODE).click();
      // The panel is the close button's header's parent.
      const panel = page.getByTestId(SEL.nodeDetail.closePanel).locator('xpath=../..');
      await expect(panel).toContainText(heading);
      await expect(panel).toContainText(/vlan=10\s*01:00:5e:01:02:03\s*\S+: p2/);
      if (process.env.LESSON_SHOTS) {
        await page.screenshot({ path: `${process.env.LESSON_SHOTS}/snoop-${locale}.png` });
      }

      await page.getByTestId(SEL.nodeDetail.closePanel).click();
      await page.getByTestId(SEL.multicast.membership('a')).click();
      await expect(row).toHaveCount(0);
      await page.locator(NODE).click();
      await expect(panel).toContainText(heading);
      await expect(panel).not.toContainText('vlan=10');
    });
  });
}
