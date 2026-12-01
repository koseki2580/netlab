import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test(
  'TC-1296: a ping crosses the VXLAN fabric, EVPN is shown, and another VNI stops it',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/tunneling/vxlan-evpn');

    await expect(page.getByTestId(SEL.demo.evpnType2)).toContainText('10.20.0.10');
    await expect(page.getByTestId(SEL.demo.evpnType5)).toContainText('10.20.0.0/24');
    await expect(page.getByTestId(SEL.demo.arpSuppressionModel)).toContainText(
      'changes nothing the simulator sends',
    );
    await expect(page.getByTestId(SEL.demo.arpSuppression)).toContainText('Suppression on — hit');
    await page.getByTestId(SEL.demo.arpSuppressionToggle).click();
    await expect(page.getByTestId(SEL.demo.arpSuppression)).toContainText(
      'floods the request to every VTEP in VNI 10000',
    );

    await page.getByTestId(SEL.demo.vxlanSend).click();
    await expect(page.getByTestId(SEL.demo.vxlanOuter)).toContainText('UDP/4789 VNI 10000');
    await expect(page.getByTestId(SEL.demo.vxlanStatus)).toContainText('Delivered');
    await expect(page.getByTestId(SEL.demo.vxlanHex)).toContainText('VNI');
    await expect(page.getByTestId(SEL.demo.vxlanHex)).toContainText('Inner Src IP');

    await page.getByTestId(SEL.demo.vxlanVniChange).click();
    await page.getByTestId(SEL.demo.vxlanSend).click();
    await expect(page.getByTestId(SEL.demo.vxlanStatus)).toContainText('VNIs do not match');
  },
);

/** REQ-449 — the challenge is reached by what the engine did: Leaf2 drops the ping for its VNI. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2899: a ping sent with another VNI on Leaf2 reaches the challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/vxlan-evpn');
    await expect(page.getByTestId('challenges')).toHaveCount(0);
    await page.getByTestId(SEL.demo.vxlanSend).click();
    const first = page.getByTestId('challenge-vni-drop');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-vni-drop-hint')).toHaveCount(0);
    await page.getByTestId('challenge-vni-drop-hint-button').click();
    await expect(page.getByTestId('challenge-vni-drop-hint')).toBeVisible();
    await page.getByTestId(SEL.demo.vxlanVniChange).click();
    await page.getByTestId(SEL.demo.vxlanSend).click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-vni-drop-why')).toContainText(
      'its own VNI is 20000, not 10000',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});
