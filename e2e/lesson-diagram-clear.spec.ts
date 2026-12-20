/**
 * REQ-796, REQ-797 — the DHCP & DNS lesson's cards leave its diagram in view,
 * and the DHCPv6 lesson writes the host's address once.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { boxesOf, settled } from './fixtures/settle';

const CARDS = ['lesson-brief', 'dhcp-card', 'dns-card'];

/** Every device the cards lie on, and the smallest device name's size in px. */
async function diagramUnderCards(page: Page) {
  await expect(page.getByTestId('topology-node').first()).toBeVisible();
  await settled(() => boxesOf(page.getByTestId('topology-node')), { what: 'the diagram' });
  return page.evaluate((cards) => {
    const covers = cards
      .map((id) => document.querySelector(`[data-testid="${id}"]`))
      .filter((card): card is Element => card !== null)
      .map((card) => card.getBoundingClientRect());
    const covered: string[] = [];
    let smallest = Infinity;
    for (const node of document.querySelectorAll<HTMLElement>('[data-testid="topology-node"]')) {
      const box = node.getBoundingClientRect();
      const name = node.innerText.split('\n').find((line) => line.trim().length > 2) ?? '';
      if (
        covers.some(
          (c) =>
            c.left < box.right && c.right > box.left && c.top < box.bottom && c.bottom > box.top,
        )
      ) {
        covered.push(name);
      }
      smallest = Math.min(smallest, (11 * box.width) / node.offsetWidth);
    }
    return { covered, smallest };
  }, CARDS);
}

for (const locale of ['en', 'ja'] as const) {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test.describe(`${locale} ${viewport.width}×${viewport.height}`, () => {
      test.use({ appLocale: locale, viewport });

      test(`TC-3880: no DHCP & DNS card lies on a device, and the names stay readable (${locale}, ${viewport.width}px)`, async ({
        page,
        demoPage,
      }) => {
        await demoPage.goto('/services/dhcp-dns');
        await demoPage.dismissBrief();
        await expect(page.getByTestId('dhcp-predict')).toBeVisible();
        const { covered, smallest } = await diagramUnderCards(page);
        expect(covered).toEqual([]);
        expect(smallest).toBeGreaterThanOrEqual(viewport.width > 600 ? 9 : 6);
        // The first action is still on the first screen.
        await expect(page.getByTestId('dhcp-run')).toBeInViewport();
      });
    });
  }
}

test.describe('DHCPv6 host address', () => {
  test.use({ appLocale: 'en', viewport: { width: 1280, height: 720 } });

  test('TC-3882: the host shows its IPv6 address once, as an IPv6 address, before and after it connects', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/dhcpv6');
    const host = page.locator('[data-id="host-1"]').first();
    await expect(host.getByTestId('topology-node-ipv6')).toHaveText('fe80::ff:fe00:a');
    await expect(host.getByTestId('topology-node-ip')).toHaveCount(0);
    // A screen reader hears the same address the diagram draws (TC-3883).
    await expect(page.locator('[aria-description*="fe80::ff:fe00:a"]')).toHaveCount(1);

    await page.getByTestId('dhcpv6-flag-m0-o1').click();
    await page.getByTestId('dhcpv6-guess-address-self').click();
    await page.getByTestId('dhcpv6-guess-dns-dhcp').click();
    await page.getByTestId('dhcpv6-send').click();
    await expect(host.getByTestId('topology-node-ipv6')).toHaveText('2001:db8:30::ff:fe00:a', {
      timeout: 20_000,
    });
    await expect(host.getByTestId('topology-node-ip')).toHaveCount(0);
  });
});
