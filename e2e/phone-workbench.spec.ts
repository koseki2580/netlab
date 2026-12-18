import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { boxesOf, settled } from './fixtures/settle';
import { SEL } from './selectors';

/**
 * REQ-762..765 — the terminal, the topology editor and the all-in-one page on a
 * phone (TC-3798..TC-3802).
 *
 * On a 390×844 phone the terminal page scrolled its diagram away while a ping
 * ran; the editor's device list and side panel (208 + 300px) took the whole
 * width and left the canvas none; the all-in-one page sent a packet by itself
 * when its Step and Trace tabs opened, and drew its devices 5px high.
 */

const PHONES = [
  ['390×844', { width: 390, height: 844 }],
  ['360×640', { width: 360, height: 640 }],
] as const;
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
  return page
    .getByTestId(SEL.canvas.root)
    .first()
    .evaluate((canvas) => {
      const box = canvas.getBoundingClientRect();
      const shown = Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
      return box.height > 0 ? shown / box.height : 0;
    });
}

/** The smallest text drawn on a device, in CSS pixels on screen. */
async function smallestDeviceText(page: Page): Promise<number> {
  const nodes = page.getByTestId(SEL.canvas.node);
  await expect(nodes.first()).toBeVisible();
  await settled(() => boxesOf(nodes), { what: 'the fit' });
  const sizes = await nodes.evaluateAll((elements) =>
    elements.flatMap((node) => {
      const el = node as HTMLElement;
      const scale = el.offsetHeight ? node.getBoundingClientRect().height / el.offsetHeight : 1;
      return [...node.querySelectorAll<HTMLElement>('*')]
        .filter(
          (child) => child.children.length === 0 && (child.textContent ?? '').trim().length > 2,
        )
        .map((child) => parseFloat(getComputedStyle(child).fontSize) * scale);
    }),
  );
  return Math.min(...sizes);
}

const traceCount = (page: Page) =>
  page.evaluate(
    () =>
      (
        (window as unknown as { __NETLAB_TRACE__?: { traces?: unknown[] } }).__NETLAB_TRACE__
          ?.traces ?? []
      ).length,
  );

for (const locale of ['en', 'ja'] as const) {
  test.describe(`on a phone (${locale})`, () => {
    test.use({ viewportPreset: 'phone', appLocale: locale });

    for (const [name, size] of PHONES) {
      /** TC-3798 */
      test(`TC-3798: ${name} the terminal keeps its diagram in view while a ping travels`, async ({
        page,
        demoPage,
      }) => {
        await page.setViewportSize(size);
        await demoPage.goto('/tools/terminal');
        await demoPage.dismissBrief();
        await expect(page.getByTestId('terminal-loading')).toHaveCount(0);
        await expect(page.getByTestId(SEL.pinnedLesson.diagram)).toBeVisible();
        // The terminal's input is on the first screen, under the diagram.
        const input = page.getByTestId('terminal-input');
        await input.scrollIntoViewIfNeeded();
        expect(await canvasInView(page)).toBeGreaterThanOrEqual(0.99);
        await input.fill('ping -c 2 www');
        await page.getByTestId('terminal-run').tap();
        await expect(page.getByTestId(SEL.canvas.packet).first()).toBeVisible();
        expect(
          await canvasInView(page),
          'the canvas while the ping travels',
        ).toBeGreaterThanOrEqual(0.99);
        // Scrolled to the panel's end, the diagram is still there.
        const panel = page.getByTestId(SEL.pinnedLesson.panel);
        await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        expect(await canvasInView(page)).toBeGreaterThanOrEqual(0.99);
        // Readable at the phone size the other lessons are held to (TC-721); a
        // 360×640 phone leaves the terminal too little height for three rows at that size.
        if (size.height >= 844) {
          expect(await smallestDeviceText(page)).toBeGreaterThanOrEqual(READABLE_PX);
        }
      });

      /** TC-3799 */
      test(`TC-3799: ${name} the topology editor gives its canvas the screen's width`, async ({
        page,
        demoPage,
      }) => {
        await page.setViewportSize(size);
        await demoPage.goto('/editor');
        const canvas = await boxOf(page.getByTestId('editor-canvas'));
        expect(canvas.x).toBeGreaterThanOrEqual(0);
        expect(canvas.width).toBeGreaterThanOrEqual(size.width - 2);
        expect(canvas.height).toBeGreaterThanOrEqual(200);
        expect(canvas.y + canvas.height).toBeLessThanOrEqual(size.height);
        // The side panel is below the canvas, not beside or over it.
        const sidebar = await boxOf(page.getByTestId('editor-sidebar'));
        expect(sidebar.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
        expect(sidebar.x + sidebar.width).toBeLessThanOrEqual(size.width + 1);
        // Every add and run button can be reached without scrolling the page sideways.
        const run = await boxOf(page.getByTestId('editor-run'));
        expect(run.x + run.width).toBeLessThanOrEqual(size.width + 1);
        const widths = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          window.innerWidth,
        ]);
        expect(widths[0]).toBeLessThanOrEqual(widths[1] as number);
      });

      /** TC-3834 */
      test(`TC-3834: ${name} the topology editor leaves its device list, hint and minimap off and its buttons 44px high`, async ({
        page,
        demoPage,
      }) => {
        await page.setViewportSize(size);
        await demoPage.goto('/editor');
        await expect(page.getByTestId('editor-canvas')).toBeVisible();
        await expect(page.getByTestId('editor-palette')).toHaveCount(0);
        await expect(page.getByTestId('editor-connect-hint')).toHaveCount(0);
        await expect(page.getByTestId('maxgraph-minimap')).toBeHidden();
        const buttons = page.getByTestId('editor-run').locator('..').getByRole('button');
        const heights = (await boxesOf(buttons)).map(([, , , height]) => height!);
        expect(heights.length).toBeGreaterThanOrEqual(7);
        for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
      });

      /** TC-3800 */
      test(`TC-3800: ${name} a router added on the editor stands on the canvas, its editor below`, async ({
        page,
        demoPage,
      }) => {
        await page.setViewportSize(size);
        await demoPage.goto('/editor');
        const nodes = page.getByTestId('editor-canvas').getByTestId(SEL.canvas.node);
        await expect(nodes).toHaveCount(4);
        // The toolbar's first button adds a router (the editor gives it no test id of its own).
        await page.getByTestId('editor-run').locator('..').getByRole('button').first().tap();
        await expect(nodes).toHaveCount(5);
        // The new device's editor opens in the panel under the canvas.
        await expect(page.getByTestId('editor-sidebar-panel-node')).toBeVisible();
        const canvas = await boxOf(page.getByTestId('editor-canvas'));
        const panel = await boxOf(page.getByTestId('editor-sidebar'));
        expect(panel.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      });
    }

    /** TC-3802 */
    test('TC-3802: the all-in-one page fits its tabs and draws its devices readable on a phone', async ({
      page,
      demoPage,
    }) => {
      for (const [, size] of PHONES) {
        await page.setViewportSize(size);
        await demoPage.goto('/comprehensive/all-in-one');
        for (const tab of ['simulation', 'failure', 'trace'] as const) {
          const button = page.getByTestId(`all-in-one-tab-${tab}`);
          const box = await boxOf(button);
          expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
          expect(box.height).toBeGreaterThanOrEqual(44);
          await button.tap();
          await expect(page.getByTestId(SEL.pinnedLesson.diagram)).toBeVisible();
          // Readable at the phone size the other lessons are held to (TC-721).
          if (size.height >= 844) {
            expect(await smallestDeviceText(page), tab).toBeGreaterThanOrEqual(READABLE_PX);
          }
        }
        const editorTab = page.getByTestId('all-in-one-tab-editor');
        await editorTab.tap();
        const canvas = await boxOf(page.getByTestId('editor-canvas'));
        expect(canvas.width).toBeGreaterThanOrEqual(size.width - 2);
        expect(canvas.height).toBeGreaterThanOrEqual(200);
      }
    });
  });
}

test.describe('the all-in-one page', () => {
  test.use({ appLocale: 'en' });

  for (const preset of ['desktop', 'phone'] as const) {
    test.describe(preset, () => {
      test.use({ viewportPreset: preset });

      /** TC-3801 */
      test(`TC-3801: on ${preset} the Step and Trace tabs send nothing until the learner sends`, async ({
        page,
        demoPage,
      }) => {
        await demoPage.goto('/comprehensive/all-in-one');
        for (const tab of ['simulation', 'trace'] as const) {
          await page.getByTestId(`all-in-one-tab-${tab}`).click();
          await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
          // Long enough for a packet sent on opening to have crossed the network.
          // eslint-disable-next-line netlab/no-fixed-waits-in-e2e -- the wait is the point: nothing may be sent in it.
          await page.waitForTimeout(2500);
          expect(await traceCount(page), `${tab}: nothing sent on opening`).toBe(0);
          await expect(page.getByTestId(SEL.canvas.packet)).toHaveCount(0);
          // Step has its own send; Trace sends with its controls' Send Packet.
          const send = page.getByTestId(
            tab === 'simulation' ? 'all-in-one-simulation-send' : SEL.demo.primaryAction,
          );
          await send.first().click();
          await expect.poll(() => traceCount(page), { message: `${tab}: one send` }).toBe(1);
        }
      });
    });
  }
});
