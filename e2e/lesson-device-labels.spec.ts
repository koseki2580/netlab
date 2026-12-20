import { expect, test } from './fixtures/harness';
import { boxesOf, settled } from './fixtures/settle';
import { SEL } from './selectors';

/**
 * REQ-788, REQ-798 — a device's name fits on its device, so the learner reads
 * it whole (TC-3858). In the IPv6 lesson "Dual-stack Server" ran past its box
 * and the canvas edge cut it to "Dual-stack Serve"; in the NAT lesson
 * "Internet Host" ran over its box's right edge, and in the Enterprise lesson
 * "Internal DNS" and "External DNS" did.
 *
 * A name wider than its box does not spread both ways: it starts at the box's
 * padding and runs out on the right, so it is the right edge that is checked,
 * against the inside of the box's border.
 */
const LESSONS = [
  '/networking/ipv6',
  '/networking/dhcpv6',
  '/networking/load-balancer',
  '/services/dhcp-dns',
  '/simulation/nat',
];
/** On a phone the Enterprise lesson opens with its areas folded, and no device is drawn. */
const WIDE_ONLY = ['/simulation/enterprise'];

for (const locale of ['en', 'ja'] as const) {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test.describe(`${locale} ${viewport.width}×${viewport.height}`, () => {
      test.use({ appLocale: locale, viewport });

      test(`TC-3858: every device name fits on its device (${locale}, ${viewport.width}px)`, async ({
        page,
        demoPage,
      }) => {
        const lessons = viewport.width > 600 ? [...LESSONS, ...WIDE_ONLY] : LESSONS;
        for (const path of lessons) {
          await demoPage.goto(path);
          await demoPage.dismissBrief();
          await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
          // The diagram eases to its fit; measure once the devices are at rest.
          await settled(() => boxesOf(page.getByTestId(SEL.canvas.node)), { what: 'the diagram' });
          const overflowing = await page.evaluate(() => {
            const canvas = document.querySelector('[data-testid="netlab-canvas"]')!;
            const edge = canvas.getBoundingClientRect();
            const out: string[] = [];
            for (const node of document.querySelectorAll<HTMLElement>(
              '[data-testid="topology-node"]',
            )) {
              const box = node.getBoundingClientRect();
              const scale = box.width / node.offsetWidth;
              const style = getComputedStyle(node);
              const inner = {
                left: box.left + parseFloat(style.borderLeftWidth) * scale,
                right: box.right - parseFloat(style.borderRightWidth) * scale,
              };
              for (const el of node.querySelectorAll<HTMLElement>('*')) {
                const text = (el.textContent ?? '').trim();
                if (el.children.length > 0 || text.length < 2) continue;
                if (el.dataset.testid?.startsWith('topology-node-ip')) continue;
                const range = document.createRange();
                range.selectNodeContents(el);
                const lines = [...range.getClientRects()].filter((line) => line.width > 0);
                const left = Math.min(...lines.map((line) => line.left));
                const right = Math.max(...lines.map((line) => line.right));
                if (left < inner.left - 0.5 || right > inner.right + 0.5 || right > edge.right) {
                  out.push(`${text} (${(right - inner.right).toFixed(1)}px past)`);
                }
              }
            }
            return out;
          });
          expect.soft(overflowing, path).toEqual([]);
        }
      });
    });
  }
}
