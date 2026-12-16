import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** Predict Host B (right or wrong), send, and wait until the packet has stopped. */
async function sendPing(page: Page) {
  await page.getByTestId('vxlan-guess-end-host-b').click();
  await page.getByTestId(SEL.demo.vxlanSend).click();
  await expect(page.getByTestId('vxlan-verdict')).toBeVisible({ timeout: 15_000 });
}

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

    await sendPing(page);
    await expect(page.getByTestId(SEL.demo.vxlanOuter)).toContainText('UDP/4789 VNI 10000');
    await expect(page.getByTestId(SEL.demo.vxlanStatus)).toContainText('Delivered');
    await page.getByTestId('vxlan-hex-fabric').click();
    await expect(page.getByTestId(SEL.demo.vxlanHex)).toContainText('VNI');
    await expect(page.getByTestId(SEL.demo.vxlanHex)).toContainText('Inner Src IP');

    await page.getByTestId('vxlan-leaf2-vni').selectOption('20000');
    await sendPing(page);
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
    // The goals show from the start, none reached before a ping.
    const first = page.getByTestId('challenge-vni-drop');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await sendPing(page);
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-vni-drop-hint')).toHaveCount(0);
    await page.getByTestId('challenge-vni-drop-hint-button').click();
    await expect(page.getByTestId('challenge-vni-drop-hint')).toBeVisible();
    await page.getByTestId('vxlan-leaf2-vni').selectOption('20000');
    // A new VNI builds a new fabric: the goals stay on screen.
    await expect(first).toHaveAttribute('data-reached', 'false');
    await sendPing(page);
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-vni-drop-why')).toContainText(
      'its own VNI is 20000, not 10000',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });

  test('TC-3072: both leaves moved to the same new VNI deliver the ping and reach the second challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/vxlan-evpn');
    const second = page.getByTestId('challenge-vni-renumbered');
    await expect(second).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-vni-renumbered-hint')).toHaveCount(0);
    await page.getByTestId('challenge-vni-renumbered-hint-button').click();
    await expect(page.getByTestId('challenge-vni-renumbered-hint')).toBeVisible();
    // Near miss: only Leaf1 moved, Leaf2 drops the ping.
    await page.getByTestId('vxlan-leaf1-vni').selectOption('30000');
    await sendPing(page);
    await expect(page.getByTestId(SEL.demo.vxlanStatus)).toContainText('VNIs do not match');
    await expect(second).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('vxlan-leaf2-vni').selectOption('30000');
    await sendPing(page);
    await expect(page.getByTestId(SEL.demo.vxlanStatus)).toContainText('Delivered');
    await expect(second).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-vni-renumbered-why')).toContainText(
      'Leaf2 VTEP also uses VNI 30000',
    );
  });
});
