import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { boxesOf, settled } from './fixtures/settle';
import { SEL } from './selectors';

/**
 * REQ-602..605 — on a phone the diagram stays in view while the learner
 * presses the buttons that move its packets.
 *
 * The multi-hop lesson scrolled as one column, so its ping button was a screen
 * below the diagram it drives and its route table floated over the panel; the
 * DNS diagram was drawn so small that its addresses were barely readable; on a
 * 360×640 phone the buttons under a pinned diagram ran under the bottom bar;
 * and on a desktop the ARP step box cut its own hint off.
 */

const P = SEL.pinnedLesson;
const SMALL_PHONE = { width: 360, height: 640 };
const READABLE_PX = 7.5;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on screen');
  return box;
}

/** How much of the canvas is inside the viewport, 0..1. */
async function canvasInView(page: Page): Promise<number> {
  return page.getByTestId(SEL.canvas.root).evaluate((canvas) => {
    const box = canvas.getBoundingClientRect();
    const shown = Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
    return box.height > 0 ? shown / box.height : 0;
  });
}

/** Press `action`, then check the whole canvas is on screen while the packet is drawn moving. */
async function pressAndWatch(page: Page, action: Locator) {
  await action.tap();
  await expect(page.getByTestId(SEL.canvas.packet).first()).toBeVisible();
  expect(await canvasInView(page), 'the canvas while the packet moves').toBeGreaterThanOrEqual(
    0.99,
  );
}

/** The smallest text drawn on a device (or in a note beside it), in CSS pixels on screen. */
async function smallestDeviceText(page: Page, pseudo = false): Promise<number> {
  const nodes = page.getByTestId(SEL.canvas.node);
  await expect(nodes.first()).toBeVisible();
  await settled(() => boxesOf(nodes), { what: 'the fit' });
  const sizes = await nodes.evaluateAll(
    (elements, notes) =>
      elements.flatMap((node) => {
        const el = node as HTMLElement;
        const scale = el.offsetHeight ? node.getBoundingClientRect().height / el.offsetHeight : 1;
        if (notes) {
          const after = getComputedStyle(node, '::after');
          return after.content === 'none' || after.content === 'normal'
            ? []
            : [parseFloat(after.fontSize) * scale];
        }
        return [...node.querySelectorAll<HTMLElement>('*')]
          .filter((el) => el.children.length === 0 && (el.textContent ?? '').trim().length > 2)
          .map((el) => parseFloat(getComputedStyle(el).fontSize) * scale);
      }),
    pseudo,
  );
  return Math.min(...sizes);
}

/** Whether every button in the action bar lies wholly above the panel, inside the viewport. */
async function actionsOnFirstScreen(page: Page) {
  const panel = await boxOf(page.getByTestId(P.panel));
  const viewportHeight = page.viewportSize()!.height;
  const buttons = page.getByTestId(P.actions).getByRole('button');
  expect(await buttons.count()).toBeGreaterThan(0);
  for (const box of await boxesOf(buttons)) {
    const [, y, , height] = box as [number, number, number, number];
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + height).toBeLessThanOrEqual(panel.y + 1);
  }
  // A strip of the panel stays on screen to scroll.
  expect(panel.y + 47).toBeLessThanOrEqual(viewportHeight);
  expect(panel.height).toBeGreaterThanOrEqual(47);
}

test.describe('on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'en' });

  /** TC-3440 */
  test('TC-3440: the multi-hop ping sits under a diagram that stays in view while the ping travels', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    await demoPage.dismissBrief();
    const send = page.getByTestId(P.ttlSend);
    const actions = page.getByTestId(P.actions);
    await expect(actions.getByTestId(P.ttlSend)).toBeVisible();
    await expect(actions.getByTestId(P.tracerouteRun)).toBeVisible();
    await actionsOnFirstScreen(page);

    await pressAndWatch(page, send);
    // What the ping did is said in the bar, under the diagram.
    await expect(page.getByTestId(P.stepStatus)).not.toBeEmpty();

    // The route table is read in the panel, under the diagram, not over it.
    const table = page.getByTestId(P.routeTable);
    await table.scrollIntoViewIfNeeded();
    const diagram = await boxOf(page.getByTestId(P.diagram));
    const panel = await boxOf(page.getByTestId(P.panel));
    const tableBox = await boxOf(table);
    expect(tableBox.y + 1).toBeGreaterThanOrEqual(diagram.y + diagram.height);
    expect(await canvasInView(page)).toBeGreaterThanOrEqual(0.99);
    expect(await table.evaluate((el) => el.closest('[data-testid="lesson-panel"]') !== null)).toBe(
      true,
    );
    expect(panel.y).toBeGreaterThanOrEqual(diagram.y + diagram.height - 1);
  });

  /** TC-3442 */
  test('TC-3442: the DNS diagram takes more of the phone, its names and notes readable, its buttons above the panel', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    await demoPage.dismissBrief();
    const diagram = await boxOf(page.getByTestId(P.diagram));
    expect(diagram.height).toBeGreaterThanOrEqual(300);
    expect(await smallestDeviceText(page)).toBeGreaterThanOrEqual(8.5);
    await actionsOnFirstScreen(page);

    await page.getByTestId(SEL.dnsLesson.guess('root')).tap();
    await pressAndWatch(page, page.getByTestId(SEL.dnsLesson.lookup('first')));
    await page.getByTestId(SEL.dnsLesson.showAll).tap();
    await expect(page.getByTestId(SEL.dnsLesson.stepCount)).toBeVisible();
    expect(await smallestDeviceText(page, true)).toBeGreaterThanOrEqual(READABLE_PX);
    await actionsOnFirstScreen(page);
  });
});

/** Lessons that scrolled their diagram away on a phone and are pinned now (REQ-605). */
const NEWLY_PINNED = [
  '/routing/multi-hop',
  '/networking/icmp',
  '/networking/segment-routing',
  '/networking/vpc',
  '/networking/load-balancer',
  '/routing/ospf-areas',
  '/simulation/enterprise',
  '/simulation/interface-aware',
  '/simulation/failure',
  '/simulation/trace-inspector',
  '/simulation/tcp-flow-control',
];

/** A send in each of five of them, and what is pressed before it. */
const SENDS: { path: string; taps: string[] }[] = [
  { path: '/routing/multi-hop', taps: [P.ttlSend] },
  {
    path: '/networking/icmp',
    taps: [
      SEL.packetFirst.icmpOwnDst('203.0.113.10'),
      SEL.packetFirst.icmpOwnTtl(2),
      SEL.packetFirst.icmpOwnSend,
    ],
  },
  { path: '/simulation/interface-aware', taps: ['interface-guess-exit-eth1', P.interfaceSend] },
  { path: '/simulation/tcp-flow-control', taps: ['tcp-flow-guess-once', P.tcpFlowRun] },
  { path: '/networking/vpc', taps: [P.vpcGuessArrives, P.vpcSend] },
];

test.describe('every lesson pinned on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'en' });

  for (const path of NEWLY_PINNED) {
    /** TC-3445 */
    test(`TC-3445: ${path} keeps the whole diagram in view with its panel scrolled to the end`, async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto(path);
      await demoPage.dismissBrief();
      await expect(page.getByTestId(P.diagram)).toBeVisible();
      const panel = page.getByTestId(P.panel);
      // The notes are placed in the panel after it first renders: scroll once there is something to.
      await expect(async () => {
        await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        expect(await panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      }).toPass();
      expect(await canvasInView(page)).toBeGreaterThanOrEqual(0.99);
      const scroll = await page.evaluate(() => {
        const el = document.scrollingElement ?? document.documentElement;
        return el.scrollTop;
      });
      expect(scroll).toBe(0);
    });
  }

  for (const { path, taps } of SENDS) {
    /** TC-3446 */
    test(`TC-3446: ${path} shows the whole diagram while its packet moves`, async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto(path);
      await demoPage.dismissBrief();
      for (const id of taps.slice(0, -1)) await page.getByTestId(id).tap();
      await pressAndWatch(page, page.getByTestId(taps[taps.length - 1]!));
    });
  }
});

test.describe('on a small phone (360×640)', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'en' });

  const PINNED = [
    '/networking/arp',
    '/simulation/nat',
    '/simulation/tcp-handshake',
    '/services/dhcp-dns',
    '/services/dns-resolution',
    '/routing/multi-hop',
  ];

  for (const path of PINNED) {
    /** TC-3443 */
    test(`TC-3443: ${path} keeps every pinned button above the panel, on screen`, async ({
      page,
      demoPage,
    }) => {
      await page.setViewportSize(SMALL_PHONE);
      await demoPage.goto(path);
      await demoPage.dismissBrief();
      await expect(page.getByTestId(P.actions).getByRole('button').first()).toBeVisible();
      await actionsOnFirstScreen(page);
      const diagram = await boxOf(page.getByTestId(P.diagram));
      expect(diagram.height).toBeGreaterThanOrEqual(119);
      expect(diagram.y).toBeGreaterThanOrEqual(0);
    });
  }
});

test.describe('on a desktop', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  /** TC-3441 */
  test('TC-3441: the multi-hop lesson keeps its route table over the diagram and its buttons in the panel', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    await demoPage.dismissBrief();
    await expect(page.getByTestId(P.actions)).toHaveCount(0);
    await expect(page.getByTestId(P.routeTable)).toHaveCount(0);
    // Beside the diagram, where they were.
    const canvas = await boxOf(page.getByTestId(SEL.canvas.root));
    for (const id of [P.ttlSend, P.tracerouteRun]) {
      const button = await boxOf(page.getByTestId(id));
      expect(button.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
    }
  });

  /** TC-3444 */
  test('TC-3444: the ARP step box shows its button, status and hint whole, and a long list scrolls inside it above the note', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/arp');
    await demoPage.dismissBrief();
    await page.getByTestId(P.arpSend).click();
    const box = page.getByTestId(P.arpStepBox);
    const hint = box.getByTestId(P.arpStepHint);
    const step = box.getByTestId(P.arpStep);
    await expect(hint).toBeVisible();

    /** The button, the status and the hint lie wholly inside the box as drawn. */
    const wholeInside = async () => {
      await box.scrollIntoViewIfNeeded();
      const frame = await boxOf(box);
      for (const part of [step, box.getByTestId(P.arpStepReadout), hint]) {
        const b = await boxOf(part);
        expect(b.y).toBeGreaterThanOrEqual(frame.y - 0.5);
        expect(b.y + b.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
      }
    };
    await wholeInside();
    expect(await box.evaluate((el) => el.scrollTop)).toBe(0);

    for (let i = 0; i < 10 && (await step.isEnabled()); i += 1) await step.click();
    await wholeInside();
    const frame = await boxOf(box);
    expect(frame.height).toBeLessThanOrEqual(161);
    const note = await boxOf(page.getByTestId(P.arpNote));
    expect(frame.y + frame.height).toBeLessThanOrEqual(note.y + 0.5);
  });
});
