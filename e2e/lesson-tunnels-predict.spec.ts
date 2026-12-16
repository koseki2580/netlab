/**
 * The GRE, MPLS L3VPN and VXLAN EVPN lessons ask before they send, and say
 * what happened once the packet has stopped (REQ-640 to REQ-642).
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

const ARRIVES = { timeout: 15_000 };

/** Press send; nothing of the outcome may show while the packet moves. */
async function sendAndWatch(page: Page, prefix: string) {
  await page.getByTestId(`${prefix}-send`).click();
  await expect(page.locator('[data-testid="canvas-packet"][data-moving="true"]')).toBeVisible();
  await expect(page.getByTestId(`${prefix}-verdict`)).toHaveCount(0);
  await expect(page.locator('[data-testid^="challenge-"][data-reached="true"]')).toHaveCount(0);
  await expect(page.getByTestId(`${prefix}-verdict`)).toBeVisible(ARRIVES);
  await expect(page.locator('[data-testid="canvas-packet"][data-moving="true"]')).toHaveCount(0);
}

test.describe('in English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3541: GRE waits for both answers and the packet, then marks each answer', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/gre');
    const send = page.getByTestId('gre-send');
    await expect(send).toBeDisabled();
    await page.getByTestId('gre-guess-read-inner').click();
    await expect(send).toBeDisabled();
    await page.getByTestId('gre-guess-end-host-b').click();
    await sendAndWatch(page, 'gre');
    await expect(page.getByTestId('gre-verdict')).toContainText('28 bytes longer');
    await expect(page.getByTestId('gre-verdict')).toHaveAttribute('data-right', 'false');
    await expect(page.getByTestId('gre-guess-read-inner')).toContainText('✗');
    await expect(page.getByTestId('gre-guess-read-outer')).toContainText('✓');
    await expect(page.getByTestId('gre-guess-end-host-b')).toContainText('✓');

    // Another key at Site B asks again.
    await page.getByTestId('gre-key-b').selectOption('200');
    await expect(page.getByTestId('gre-verdict')).toHaveCount(0);
    await page.getByTestId('gre-guess-read-outer').click();
    await page.getByTestId('gre-guess-end-site-b').click();
    await sendAndWatch(page, 'gre');
    await expect(page.getByTestId('gre-verdict')).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId('gre-verdict')).toContainText('key 100');
    await expect(page.getByTestId('gre-verdict')).toContainText('uses 200');
    await expect(page.getByTestId('challenge-gre-key-drop')).toHaveAttribute(
      'data-reached',
      'true',
    );
  });

  test('TC-3543: MPLS shows no labels before the packet stops, then why P removed one', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/mpls-l3vpn');
    await expect(page.getByTestId('mpls-send')).toBeDisabled();
    await expect(page.getByTestId('mpls-stack')).toHaveCount(0);
    await expect(page.getByTestId('canvas-packet')).toHaveCount(0);
    await page.getByTestId('mpls-guess-stack-3-24010').click();
    await sendAndWatch(page, 'mpls');
    await expect(page.getByTestId('mpls-guess-stack-3-24010')).toContainText('✗');
    await expect(page.getByTestId('mpls-guess-stack-24010')).toContainText('✓');
    await expect(page.getByTestId('mpls-verdict')).toContainText('P removed 16001');
    await expect(page.getByTestId('mpls-stack')).toHaveText('P → PE2: 24010');
  });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3544: VXLAN marks a wrong prediction and names both VNIs', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/vxlan-evpn');
    await page.getByTestId('vxlan-leaf2-vni').selectOption('20000');
    await expect(page.getByTestId('vxlan-send')).toBeDisabled();
    await page.getByTestId('vxlan-guess-end-host-b').click();
    await sendAndWatch(page, 'vxlan');
    const verdict = page.getByTestId('vxlan-verdict');
    await expect(verdict).toContainText('予想とちがいました');
    await expect(verdict).toContainText('VNI 10000');
    await expect(verdict).toContainText('20000 だけ');
    await expect(page.getByTestId('vxlan-guess-end-leaf2')).toContainText('✓');
  });
});

test.describe('on a phone', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  for (const { path, prefix, picks } of [
    { path: 'gre', prefix: 'gre', picks: ['read-outer', 'end-host-b'] },
    { path: 'mpls-l3vpn', prefix: 'mpls', picks: ['stack-24010'] },
    { path: 'vxlan-evpn', prefix: 'vxlan', picks: ['end-host-b'] },
  ]) {
    test(`TC-3545: ${path} keeps the whole diagram in view while the packet moves`, async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto(`/networking/tunneling/${path}`);
      await demoPage.dismissBrief();
      for (const pick of picks) await page.getByTestId(`${prefix}-guess-${pick}`).tap();
      await page.getByTestId(`${prefix}-send`).tap();
      await expect(page.locator('[data-testid="canvas-packet"][data-moving="true"]')).toBeVisible();
      await expect(page.getByTestId('netlab-canvas')).toBeInViewport({ ratio: 0.99 });
      await expect(page.getByTestId(`${prefix}-verdict`)).toBeInViewport(ARRIVES);
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide).toBeLessThanOrEqual(0);
    });
  }
});
