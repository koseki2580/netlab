import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';
import { boxesOf, settled } from './fixtures/settle';

/** REQ-665 — no link is drawn through a device it does not connect (TC-3591). */

/** Links whose drawn line passes through the box of a device away from both its ends. */
async function linksThroughDevices(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="netlab-canvas"]')!;
    // The devices are HTML boxes the canvas draws inside its SVG.
    const boxes = [...canvas.querySelectorAll<HTMLElement>('div[data-id]')]
      .filter((node) => node.getBoundingClientRect().width > 20)
      .map((node) => ({ id: node.dataset.id!, box: node.getBoundingClientRect() }));
    const hits = new Set<string>();
    let links = 0;
    for (const path of canvas.querySelectorAll<SVGPathElement>('svg path')) {
      const matrix = path.getScreenCTM();
      const length = path.getTotalLength();
      if (!matrix || length < 4 || path.closest('marker, defs, div[data-id]')) continue;
      const at = (part: number) => path.getPointAtLength(length * part).matrixTransform(matrix);
      const inside = (point: DOMPoint, box: DOMRect, margin: number) =>
        point.x > box.left + margin &&
        point.x < box.right - margin &&
        point.y > box.top + margin &&
        point.y < box.bottom - margin;
      links += 1;
      const ends = [at(0), at(1)];
      for (const { id, box } of boxes) {
        if (ends.some((end) => inside(end, box, -8))) continue;
        for (let part = 0; part <= 1; part += 0.01) {
          if (inside(at(part), box, 3)) {
            hits.add(`${id} at ${path.id || path.getAttribute('data-testid') || 'path'}`);
            break;
          }
        }
      }
    }
    if (boxes.length < 2) return ['no devices found'];
    if (links === 0) return ['no links found'];
    return [...hits];
  });
}

async function diagramAtRest(page: Page) {
  await expect(page.getByTestId('netlab-canvas').first()).toBeVisible();
  const canvas = page.getByTestId('netlab-canvas').first();
  await settled(() => boxesOf(canvas.locator('div[data-id]')), { what: 'the diagram' });
}

const PHONE = { width: 390, height: 844 };

for (const path of [
  '/networking/vlan',
  '/networking/wireless',
  '/basic/star',
  '/areas/dmz',
  '/simulation/step',
  '/networking/ipv6',
  '/networking/rstp',
]) {
  test(`TC-3591: on a phone ${path} draws no link through another device`, async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(PHONE);
    await demoPage.goto(path);
    await diagramAtRest(page);
    expect(await linksThroughDevices(page)).toEqual([]);
  });
}

/** REQ-773 — the load balancer draws no link through web2, on a desktop or a phone (TC-3820). */
for (const size of [PHONE, { width: 1280, height: 720 }]) {
  test(`TC-3820: at ${size.width}x${size.height} the load balancer draws no link through another device`, async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(size);
    await demoPage.goto('/networking/load-balancer');
    await diagramAtRest(page);
    expect(await linksThroughDevices(page)).toEqual([]);
  });
}

/**
 * REQ-761 — lessons whose phone places are worked out automatically (TC-3797).
 * Three to a row drew the terminal's client link through the laptop and the
 * DHCP server; now they stand where no link crosses a device it does not join.
 */
const ARRANGED_FOR_PHONE = [
  '/tools/terminal',
  '/simulation/nat',
  '/services/dhcp-dns',
  '/networking/ecmp',
  '/networking/load-balancer',
  '/networking/ha',
  '/networking/tunneling/gre',
  '/networking/tunneling/mpls-l3vpn',
  '/networking/segment-routing',
  '/networking/ipv6-routing',
  '/networking/vpc',
  '/routing/ospf-convergence',
  '/routing/ospf-areas',
  '/simulation/trace-inspector',
];

test('TC-3797: on a phone the lessons arranged automatically draw no link through another device', async ({
  page,
  demoPage,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize(PHONE);
  const found: Record<string, string[]> = {};
  for (const path of ARRANGED_FOR_PHONE) {
    await demoPage.goto(path);
    await demoPage.dismissBrief();
    await diagramAtRest(page);
    const hits = await linksThroughDevices(page);
    if (hits.length > 0) found[path] = hits;
    const smallest = await page.getByTestId(SEL.canvas.node).evaluateAll((nodes) =>
      Math.min(
        ...nodes.flatMap((node) => {
          const el = node as HTMLElement;
          const scale = el.offsetHeight ? node.getBoundingClientRect().height / el.offsetHeight : 1;
          return [...node.querySelectorAll<HTMLElement>('*')]
            .filter(
              (child) => child.children.length === 0 && (child.textContent ?? '').trim().length > 2,
            )
            .map((child) => parseFloat(getComputedStyle(child).fontSize) * scale);
        }),
      ),
    );
    if (smallest < 7.5)
      found[path] = [...(found[path] ?? []), `device text ${smallest.toFixed(1)}px`];
  }
  expect(found).toEqual({});
});

test('TC-3591: on a phone the wireless diagram stands above its text, not over it', async ({
  page,
  demoPage,
}) => {
  await page.setViewportSize(PHONE);
  await demoPage.goto('/networking/wireless');
  await diagramAtRest(page);
  const canvas = (await page.getByTestId('netlab-canvas').first().boundingBox())!;
  const text = (await page.getByTestId('wireless-distance-value').boundingBox())!;
  expect(text.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
});

const TEMPLATES = [
  ...[
    'cable-off',
    'choose-address',
    'host-address',
    'host-blank',
    'prefix-fit',
    'router-address',
    'which-pc',
  ].map((id) => `l1-${id}`),
  ...[
    'acl-permit',
    'choose-root',
    'choose-static-default',
    'static-missing',
    'static-nexthop',
    'static-return',
    'stp-root',
    'trunk-allowed',
    'vlan-access',
    'vlan-separate',
  ].map((id) => `l2-${id}`),
  ...[
    'acl-order',
    'acl-port',
    'acl-replies',
    'bgp-exit',
    'bgp-med',
    'choose-longest',
    'ospf-both-ways',
    'ospf-dr',
    'ospf-prefer',
    'static-both-ways',
    'two-faults',
  ].map((id) => `l3-${id}`),
];

for (const [name, size] of [
  ['a phone', PHONE],
  ['a 1280×720 screen', { width: 1280, height: 720 }],
] as const) {
  test(`TC-3591: on ${name} no exercise draws a link through another device`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    const found: Record<string, string[]> = {};
    for (const template of TEMPLATES) {
      await page.goto(`/#/exercises/do/${template}~0`);
      await expect(page.getByTestId(SEL.exercises.panel)).toHaveAttribute(
        'data-exercise-id',
        `${template}~0`,
      );
      await diagramAtRest(page);
      const hits = await linksThroughDevices(page);
      if (hits.length > 0) found[template] = hits;
    }
    expect(found).toEqual({});
  });
}
