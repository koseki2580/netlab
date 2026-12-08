import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-515..517 — the multicast lesson waits for the learner, says what one send
 * did for each receiver, and draws its ports where links do not cross devices.
 *
 * A learner review found a packet sent on load (RESULT "DROPPED" before any
 * press), IGMP snooping keeping a copy off a port shown as a red failure with
 * "dropped here" at SW1, and links to Receiver-A and Receiver-C drawn through
 * Receiver-B's box, with fa0/2 and fa0/3 named in the text but nowhere drawn.
 */
const PATH = '/networking/multicast';

/** The colour a locator is drawn in, and the lesson's red, resolved in the same place. */
async function colourAndRed(locator: Locator) {
  return locator.evaluate((node) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--netlab-accent-red)';
    node.parentElement!.appendChild(probe);
    const red = getComputedStyle(probe).color;
    probe.remove();
    return { colour: getComputedStyle(node).color, red };
  });
}

/** What the lesson draws under a device: the ::after of its box. */
async function drawnUnder(page: Page, nodeId: string) {
  return page
    .locator(`[data-id="${nodeId}"] [data-testid="topology-node"]`)
    .evaluate((node) => getComputedStyle(node, '::after').content);
}

test.describe('in English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3262: nothing is sent on open; after A joins and sends, A received and B was kept off by snooping', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
    const result = page.getByTestId(SEL.multicast.result);
    await expect(result).toHaveText('not sent');
    expect(await demoPage.traces()).toEqual([]);
    await expect(page.getByTestId(SEL.multicast.outcome('a'))).toHaveCount(0);
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '0');

    await page.getByTestId(SEL.multicast.membership('a')).click();
    await page.getByTestId(SEL.multicast.send).click();

    await expect(result).toHaveText('A received');
    const { colour, red } = await colourAndRed(result);
    expect(colour).not.toBe(red);
    await expect(page.getByTestId(SEL.multicast.outcome('a'))).toHaveText(
      'Receiver-A: received (SW1 sent it out of fa0/2)',
    );
    await expect(page.getByTestId(SEL.multicast.outcome('b'))).toContainText(
      'not sent: SW1 kept it off fa0/3 (IGMP snooping',
    );
    // The diagram and the timeline show A's delivered copy, not B's.
    await expect(page.getByTestId('trace-summary')).toContainText(/delivered/i);
    await expect(
      page.getByTestId(SEL.traceFilter.hop).filter({ hasText: 'DELIVER' }).first(),
    ).toBeVisible();
    await expect(page.getByTestId('canvas-hop-bubble').filter({ hasText: /drop/i })).toHaveCount(0);
    expect(await drawnUnder(page, 'receiver-a')).toContain('received');
    expect(await drawnUnder(page, 'receiver-b')).toContain('kept off by snooping');
  });

  test('TC-3263: no link is drawn through a device, and every host shows its SW1 port and VLAN', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    const nodes = page.getByTestId(SEL.canvas.node);
    await expect(nodes).toHaveCount(5);
    const crossings = await page.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll('[data-testid="topology-node"]')).map(
        (node) => {
          const box = node.getBoundingClientRect();
          const id = node.closest('[data-id]')?.getAttribute('data-id') ?? '?';
          // Inset, so a link that ends on the box's edge is not counted.
          return { id, l: box.left + 4, r: box.right - 4, t: box.top + 4, b: box.bottom - 4 };
        },
      );
      const found: string[] = [];
      const paths = Array.from(document.querySelectorAll<SVGPathElement>('.netlab-edge path'));
      for (const path of paths) {
        const matrix = path.getScreenCTM();
        const length = path.getTotalLength();
        if (!matrix || !(length > 0)) continue;
        for (let at = 0; at <= length; at += 2) {
          const local = path.getPointAtLength(at);
          const x = matrix.a * local.x + matrix.c * local.y + matrix.e;
          const y = matrix.b * local.x + matrix.d * local.y + matrix.f;
          for (const box of boxes) {
            if (x > box.l && x < box.r && y > box.t && y < box.b) found.push(box.id);
          }
        }
      }
      return { paths: paths.length, through: [...new Set(found)] };
    });
    expect(crossings.paths, 'the links are drawn').toBeGreaterThanOrEqual(4);
    expect(crossings.through).toEqual([]);
    expect(await drawnUnder(page, 'sender')).toContain('SW1 fa0/1 · VLAN 10');
    expect(await drawnUnder(page, 'receiver-a')).toContain('SW1 fa0/2 · VLAN 10');
    expect(await drawnUnder(page, 'receiver-b')).toContain('SW1 fa0/3 · VLAN 10');
    expect(await drawnUnder(page, 'receiver-c')).toContain('SW1 fa0/4 · VLAN 20');
  });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3264: the result and each receiver’s outcome read in Japanese', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto(PATH);
    await expect(page.getByTestId(SEL.multicast.result)).toHaveText('未送信');
    await page.getByTestId(SEL.multicast.membership('a')).click();
    await page.getByTestId(SEL.multicast.send).click();
    await expect(page.getByTestId(SEL.multicast.result)).toHaveText('A が受信');
    await expect(page.getByTestId(SEL.multicast.outcome('a'))).toContainText('受信');
    await expect(page.getByTestId(SEL.multicast.outcome('b'))).toContainText(
      'SW1 は fa0/3 に出さなかった',
    );
    expect(await drawnUnder(page, 'receiver-b')).toContain('スヌーピングで出さず');
  });
});
