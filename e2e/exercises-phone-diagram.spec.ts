import type { Page } from '@playwright/test';
import { TEMPLATES } from '../demo/exercises/templates';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-779, REQ-780 — an exercise's diagram on a phone is drawn large enough to
 * read. The brief and its goals stood above the diagram and left it the rest
 * of the screen: on the school-router exercise (eight devices, four rows) that
 * was about 155px, and the device names were drawn 2.5px high.
 */
const X = SEL.exercises;
const READABLE_PX = 7.5;

async function openExercise(page: Page, id: string) {
  await page.goto(`/#/exercises/do/${id}`);
  await expect(page.getByTestId(X.panel)).toHaveAttribute('data-exercise-id', id);
  await expect(page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).last()).toBeVisible();
}

/** The smallest name or address on a device of the diagram, in screen pixels. */
async function smallestDeviceText(page: Page): Promise<number> {
  return page
    .getByTestId(X.diagram)
    .getByTestId(SEL.canvas.node)
    .evaluateAll((nodes) =>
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
}

async function rect(page: Page, testId: string) {
  const found = await page.getByTestId(testId).first().boundingBox();
  if (!found) throw new Error(`${testId} is not laid out`);
  return { top: found.y, bottom: found.y + found.height, height: found.height };
}

for (const locale of ['en', 'ja'] as const) {
  test.describe(`${locale}, 390×844`, () => {
    test.use({ viewportPreset: 'phone', appLocale: locale });

    /** TC-3836 — every kind of exercise: device text at least 7.5px, the diagram at least 240px high. */
    test(`TC-3836: every exercise draws its devices readably on a phone (${locale})`, async ({
      page,
    }) => {
      test.setTimeout(300_000);
      const found: Record<string, string> = {};
      for (const template of TEMPLATES) {
        const id = `${template.id}~0`;
        await openExercise(page, id);
        const diagram = await rect(page, X.diagram);
        const smallest = await smallestDeviceText(page);
        if (diagram.height < 240 || smallest < READABLE_PX)
          found[id] =
            `diagram ${Math.round(diagram.height)}px, device text ${smallest.toFixed(1)}px`;
      }
      expect(found).toEqual({});
    });

    /**
     * TC-3837 — the first screen holds the whole diagram, the exercise's title and
     * task, and Check; the goals are read by scrolling the text under the
     * diagram, which stays where it is.
     */
    test(`TC-3837: the diagram stays on screen while the brief and goals scroll under it (${locale})`, async ({
      page,
    }) => {
      const id = 'l1-router-address~0';
      await openExercise(page, id);
      const bar = await rect(page, X.actions);
      const diagram = await rect(page, X.diagram);
      expect(diagram.top).toBeGreaterThanOrEqual(0);
      expect(diagram.bottom).toBeLessThanOrEqual(bar.top);
      for (const device of await page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).all()) {
        await expect(device).toBeInViewport({ ratio: 1 });
      }
      await expect(page.getByTestId(X.brief).getByRole('heading', { level: 2 })).toBeInViewport({
        ratio: 1,
      });
      await expect(page.getByTestId(X.check)).toBeInViewport({ ratio: 1 });

      const exercise = TEMPLATES.find((entry) => entry.id === 'l1-router-address')!.generate(0);
      const lastGoal = page.getByTestId(X.goal(exercise.checks.at(-1)!.id));
      await lastGoal.scrollIntoViewIfNeeded();
      await expect(lastGoal).toBeInViewport({ ratio: 1 });
      expect((await lastGoal.boundingBox())!.y).toBeLessThan(bar.top);
      // The diagram has not moved.
      expect((await rect(page, X.diagram)).top).toBeCloseTo(diagram.top, 0);
    });
  });
}

/** TC-3838 — a 360×640 phone: Check, the diagram and the title are on the first screen, nothing scrolls sideways. */
test.describe('360×640', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, appLocale: 'ja' });
  test('TC-3838: on a small phone the diagram and Check share the first screen', async ({
    page,
  }) => {
    for (const id of ['l1-router-address~0', 'l1-host-address~0', 'l2-vlan-access~0']) {
      await openExercise(page, id);
      const bar = await rect(page, X.actions);
      const diagram = await rect(page, X.diagram);
      expect(diagram.top, id).toBeGreaterThanOrEqual(0);
      expect(diagram.bottom, id).toBeLessThanOrEqual(bar.top);
      expect(diagram.height, id).toBeGreaterThanOrEqual(200);
      await expect(page.getByTestId(X.check)).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId(X.brief).getByRole('heading', { level: 2 })).toBeInViewport();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, id).toBeLessThanOrEqual(360);
    }
  });
});
