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

for (const path of ['/networking/vlan', '/networking/wireless']) {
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
