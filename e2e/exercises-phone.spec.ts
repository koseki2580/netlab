import type { Locator, Page } from '@playwright/test';
import { TEMPLATES } from '../demo/exercises/templates';
import { expect, test, VIEWPORTS } from './fixtures/harness';
import { changeSomethingWrong } from './exerciseMoves';
import { SEL } from './selectors';

/**
 * TC-525 to TC-527 — an exercise on a 390×844 phone, held in one hand.
 *
 * The page used to stack the brief, a 280px diagram and the form, so on the
 * simplest exercise the last row of devices sat under the Check bar and on a
 * longer one the diagram was off the first screen altogether. Now the diagram
 * takes whatever the brief leaves above the bar.
 */
const X = SEL.exercises;
const { width: WIDTH, height: HEIGHT } = VIEWPORTS.phone;

test.use({ viewportPreset: 'phone', appLocale: 'ja' });

const firstOf = (level: number) =>
  TEMPLATES.filter((template) => template.level === level).map((template) => `${template.id}~0`);

async function openAt(page: Page, path: string) {
  await page.goto(`/#${path}`);
  await page.getByTestId(SEL.app.root).waitFor();
}

async function openExercise(page: Page, id: string) {
  await openAt(page, `/exercises/do/${id}`);
  await expect(page.getByTestId(X.panel)).toHaveAttribute('data-exercise-id', id);
  await expect(page.getByTestId(X.check)).toBeVisible();
  // The canvas keeps a device hidden until it has measured and placed it.
  await expect(page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).last()).toBeVisible();
}

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('the element is not laid out');
  return {
    top: found.y,
    bottom: found.y + found.height,
    left: found.x,
    right: found.x + found.width,
  };
}

async function noSidewaysScroll(page: Page) {
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
    window.innerWidth,
  ]);
  expect(widths[0], 'the page is no wider than the screen').toBeLessThanOrEqual(WIDTH);
  expect(widths[1], 'the body is no wider than the screen').toBeLessThanOrEqual(WIDTH);
}

/**
 * TC-525, TC-903 — level 1 is where a learner with a phone and no background starts:
 * the network, the exercise's title and Check are on the first screen, with
 * nothing to scroll for; the task and its goals are read by scrolling the text
 * under the diagram, which stays pinned (REQ-779, TC-3837). Six exercises of
 * each kind, because a longer brief used to leave the diagram less room.
 */
for (const template of TEMPLATES.filter((entry) => entry.level === 1)) {
  test(`${template.id}: every device, the title and Check are on the first screen, the goals under them`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    for (let seed = 0; seed < 6; seed += 1) {
      const id = `${template.id}~${seed}`;
      await openExercise(page, id);
      const bar = await box(page.getByTestId(X.actions));
      const check = await box(page.getByTestId(X.check));
      expect(check.top, id).toBeGreaterThanOrEqual(0);
      expect(check.bottom, id).toBeLessThanOrEqual(HEIGHT);

      const diagram = await box(page.getByTestId(X.diagram));
      expect(diagram.top, id).toBeGreaterThanOrEqual(0);
      const devices = await page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).all();
      expect(devices.length, id).toBe(template.generate(seed).start.nodes.length);
      for (const device of devices) {
        const drawn = await box(device);
        expect(drawn.top, id).toBeGreaterThanOrEqual(diagram.top);
        expect(drawn.bottom, id).toBeLessThanOrEqual(bar.top);
        expect(drawn.left, id).toBeGreaterThanOrEqual(0);
        expect(drawn.right, id).toBeLessThanOrEqual(WIDTH);
      }
      // The brief begins under the diagram, its title on screen.
      const brief = await box(page.getByTestId(X.brief));
      expect(brief.top, id).toBeGreaterThanOrEqual(diagram.bottom);
      await expect(page.getByTestId(X.brief).getByRole('heading', { level: 2 })).toBeInViewport({
        ratio: 1,
      });
      // Every goal is reached by scrolling the text, above the bar, the diagram still in place.
      for (const goal of template.generate(seed).checks) {
        const line = page.getByTestId(X.goal(goal.id));
        await line.scrollIntoViewIfNeeded();
        await expect(line).toBeInViewport({ ratio: 1 });
        expect((await box(line)).bottom, id).toBeLessThanOrEqual(bar.top);
      }
      expect((await box(page.getByTestId(X.diagram))).top, id).toBeCloseTo(diagram.top, 0);
      await noSidewaysScroll(page);
    }
  });
}

/**
 * TC-526, TC-904, TC-3839 — at every level: Check never leaves the screen, nothing scrolls
 * sideways, the diagram at least begins on the first screen and can be
 * scrolled to, and the result is brought into view when Check is pressed.
 */
for (const id of ['l1-host-address~0', 'l1-choose-address~0', ...firstOf(2)]) {
  test(`${id}: Check stays on screen, and its result comes into view`, async ({ page }) => {
    await openExercise(page, id);
    const bar = await box(page.getByTestId(X.actions));
    const diagram = await box(page.getByTestId(X.diagram));
    expect(diagram.top, 'the diagram begins above the Check bar').toBeLessThan(bar.top - 44);
    await noSidewaysScroll(page);

    const isDesign = (await page.getByTestId(X.settings).count()) === 0;
    if (!isDesign) await changeSomethingWrong(page);
    await page.getByTestId(X.check).tap();
    if (isDesign) {
      // Nothing is run before a design is chosen; the page says so where the learner is looking.
      await expect(page.getByTestId(X.designNeeded)).toBeInViewport();
    } else {
      await expect(page.getByTestId(X.result)).toHaveAttribute('data-passed', 'false');
      await expect(page.getByTestId(X.resultSummary)).toBeInViewport({ ratio: 1 });
      // The bar is taller now: the hint button and what a hint costs have joined Check.
      const barNow = await box(page.getByTestId(X.actions));
      const summary = await box(page.getByTestId(X.resultSummary));
      expect(summary.bottom, 'the result is not under the Check bar').toBeLessThanOrEqual(
        barNow.top,
      );
      // TC-545 — on a phone too: the hint is beside Check, on screen, after the first miss.
      await expect(page.getByTestId(X.actions).getByTestId(X.hint)).toBeInViewport({ ratio: 1 });
    }
    const after = await box(page.getByTestId(X.check));
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.bottom).toBeLessThanOrEqual(HEIGHT);

    // The diagram is still reachable, whole.
    await page.getByTestId(X.diagram).scrollIntoViewIfNeeded();
    await expect(page.getByTestId(X.diagram)).toBeInViewport({ ratio: 0.5 });
    await noSidewaysScroll(page);
  });
}

/** Every control a finger has to hit on these pages, with its height. */
async function controlHeights(scope: Locator): Promise<{ name: string; height: number }[]> {
  return scope.locator('button, input, select, a[href]').evaluateAll((controls) =>
    controls
      .filter((control) => (control as HTMLElement).offsetParent !== null)
      .map((control) => ({
        name:
          control.getAttribute('data-testid') ??
          `${control.tagName.toLowerCase()} “${(control.textContent ?? '').trim().slice(0, 24)}”`,
        height: Math.round(control.getBoundingClientRect().height),
      })),
  );
}

/** TC-527, TC-908 — nothing a finger has to hit is smaller than 44px. */
test('every control of an exercise is at least 44px high', async ({ page }) => {
  for (const id of [
    'l1-host-address~0',
    'l2-vlan-separate~0',
    'l2-acl-permit~0',
    'l2-static-missing~0',
  ]) {
    await openExercise(page, id);
    // With a hint open and the way out asked for, so those controls are measured too.
    await changeSomethingWrong(page);
    await page.getByTestId(X.check).tap();
    await expect(page.getByTestId(X.result)).toHaveAttribute('data-passed', 'false');
    await page.getByTestId(X.hint).tap();
    await page.getByTestId(X.giveUp).tap();
    const controls = [
      ...(await controlHeights(page.getByTestId(X.panel))),
      ...(await controlHeights(page.getByTestId(X.actions))),
      ...(await controlHeights(page.getByTestId(X.backToLevel).locator('..'))),
    ];
    expect(controls.length).toBeGreaterThan(5);
    expect(
      controls.filter((control) => control.height < 44),
      `controls under 44px on ${id}`,
    ).toEqual([]);
  }
});

test('every control of the hub, a level, placement and the record is at least 44px high', async ({
  page,
}) => {
  for (const path of [
    '/exercises',
    '/exercises/level/1',
    '/exercises/placement',
    '/exercises/report',
  ]) {
    await openAt(page, path);
    const main = page.getByTestId(
      path === '/exercises/placement'
        ? X.placementQuestion
        : path === '/exercises/report'
          ? X.reportExport
          : X.level(1),
    );
    await expect(main).toBeVisible();
    // The column of cards the page is made of.
    const controls = await controlHeights(main.locator('..'));
    expect(controls.length).toBeGreaterThan(1);
    expect(
      controls.filter((control) => control.height < 44),
      `controls under 44px on ${path}`,
    ).toEqual([]);
    await noSidewaysScroll(page);
  }
  // TC-905 — in the middle of placement there is one more control: the way out.
  await openAt(page, '/exercises/placement');
  await page.getByTestId(X.placementAnswer('no')).tap();
  const stop = await box(page.getByTestId(X.placementStop));
  expect(stop.bottom - stop.top).toBeGreaterThanOrEqual(44);
});

/**
 * TC-595 — a finger on a cable switches it, as a mouse does, anywhere in a
 * band at least 24px wide around the line; the cable stays drawn as a cable
 * (red dashes while it is out), with no editor handles on it.
 */
test('a tap on a cable of the diagram, or just beside it, plugs it in and unplugs it', async ({
  page,
}) => {
  const id = 'l1-cable-off~0';
  const [fix] = TEMPLATES.find((entry) => entry.id === 'l1-cable-off')?.generate(0).reference ?? [];
  if (fix?.kind !== 'link-state') throw new Error('the pinned cable exercise changed');
  await openExercise(page, id);
  const cable = page.locator(`g.netlab-edge[data-edge-id="${fix.edgeId}"]`);
  await expect(cable).toHaveAttribute('data-edge-state', 'down');
  // Halfway along the drawn line, and which way is across it: a cable drawn
  // along one row and then down has no line at the middle of its box.
  const line = await cable
    .locator('path')
    .first()
    .evaluate((path) => {
      const svg = path as SVGPathElement;
      const half = svg.getTotalLength() / 2;
      const matrix = svg.getScreenCTM()!;
      const at = (length: number) => svg.getPointAtLength(length).matrixTransform(matrix);
      const [before, middle, after] = [at(half - 2), at(half), at(half + 2)];
      const across =
        Math.abs(after.x - before.x) >= Math.abs(after.y - before.y)
          ? { x: 0, y: 1 }
          : { x: 1, y: 0 };
      return { x: middle.x, y: middle.y, across };
    });
  const toggle = page.getByTestId(`exercise-setting-link-state-${fix.edgeId}-toggle`);

  // 10px off the line: outside the line the canvas draws, inside the band.
  await page.touchscreen.tap(line.x + 10 * line.across.x, line.y + 10 * line.across.y);
  await expect(cable).toHaveAttribute('data-edge-state', 'up');
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await page.getByTestId(X.diagram).scrollIntoViewIfNeeded();
  const again = await cable
    .locator('path')
    .first()
    .evaluate((path) => {
      const svg = path as SVGPathElement;
      const { x, y } = svg
        .getPointAtLength(svg.getTotalLength() / 2)
        .matrixTransform(svg.getScreenCTM()!);
      return { x, y };
    });
  await page.touchscreen.tap(again.x, again.y);
  await expect(cable).toHaveAttribute('data-edge-state', 'down');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  // Still drawn as a cable that is out.
  await expect(cable.locator('path[stroke-dasharray]')).not.toHaveCount(0);
});

/**
 * TC-596 — what cannot be read on the picture is read under it: every device
 * with its address, in text of at least 12px, covering no device.
 */
for (const id of ['l1-which-pc~0', 'l2-vlan-access~0', 'l2-stp-root~0']) {
  test(`${id}: every device and what the exercise is about is listed under the diagram`, async ({
    page,
  }) => {
    await openExercise(page, id);
    const exercise = TEMPLATES.find((entry) => id.startsWith(`${entry.id}~`))?.generate(0);
    if (!exercise) throw new Error(`no ${id}`);
    const legend = page.getByTestId(X.diagramNotes);
    await expect(legend).toHaveAttribute('data-legend', '');
    for (const node of exercise.start.nodes) {
      // A switch is listed where the exercise is about it (a trunk's list, a priority).
      if (node.data.role === 'switch' && !id.startsWith('l2-stp')) continue;
      await expect(legend).toContainText(node.data.label);
      if (typeof node.data.ip === 'string') await expect(legend).toContainText(node.data.ip);
    }
    if (id.startsWith('l2-vlan')) await expect(legend).toContainText('VLAN');
    if (id.startsWith('l2-stp')) await expect(legend).toContainText('優先度');
    expect(
      await legend.evaluate((list) => parseFloat(getComputedStyle(list).fontSize)),
    ).toBeGreaterThanOrEqual(12);
    const listed = await box(legend);
    for (const device of await page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).all()) {
      expect((await box(device)).bottom, 'the legend covers no device').toBeLessThanOrEqual(
        listed.top + 1,
      );
    }
  });
}
