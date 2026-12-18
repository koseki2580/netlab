import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { Exercise, SettingChange } from '../demo/exercises/model/types';
import { explain, levelSummary } from '../demo/exercises/store/estimate';
import { buildPool, exerciseById } from '../demo/exercises/templates';
import { refOf } from '../demo/exercises/templates/shared/exercise';
import { hostCandidates } from '../demo/exercises/ui/candidates';
import { settingTestId } from '../demo/exercises/ui/describe';
import { expect, test } from './fixtures/harness';
import type { DemoPage } from './pages/DemoPage';
import { changeSomethingWrong } from './exerciseMoves';
import { SEL } from './selectors';

/**
 * TC-513 to TC-524, TC-532 to TC-535, TC-537 to TC-539, TC-543, TC-545 and TC-546 — hands-on exercises, as a learner meets them: from the
 * gallery to a level, one exercise from brief to pass, the ways out (hints,
 * the answer), a switch exercise and a choose-a-design exercise, the record
 * surviving a reload, both languages, placement and export.
 *
 * The exercises are pinned by id. An id always generates the same exercise
 * (TC-470), so what a test needs to know about one — its goals, the setting it
 * allows, its reference — is read from the generator, not written here twice.
 */
const X = SEL.exercises;

const HOST = 'l1-host-address~0';
const VLAN = 'l2-vlan-separate~0';
const DESIGN = 'l1-choose-address~0';

function exercise(id: string): Exercise {
  const found = exerciseById(id);
  if (!found) throw new Error(`no exercise ${id}`);
  return found;
}

async function open(page: Page, demoPage: DemoPage, id: string) {
  await demoPage.goto(`/exercises/do/${id}`);
  await expect(page.getByTestId(X.panel)).toHaveAttribute('data-exercise-id', id);
  await expect(page.getByTestId(X.check)).toBeVisible();
}

async function check(page: Page, passed: boolean) {
  await page.getByTestId(X.check).click();
  await expect(page.getByTestId(X.result)).toHaveAttribute('data-passed', String(passed));
  await expect(page.getByTestId(X.result)).not.toHaveAttribute('data-stale', '');
}

/**
 * The host exercise's chips: the address that works and one that does not.
 * By their text, not their place: the order of the chips belongs to the
 * attempt (TC-579), so no place can be known beforehand.
 */
function hostChips(): { right: string; wrong: string; hostId: string } {
  const found = exercise(HOST);
  const [ref] = found.allowed;
  if (ref?.kind !== 'host-ip') {
    throw new Error('the pinned exercise is not a host-address exercise any more');
  }
  const parts = hostCandidates(found.start, ref.nodeId, `${found.id}|${settingTestId(ref)}`);
  const [wrong] = parts?.wrong ?? [];
  if (!parts || wrong === undefined)
    throw new Error('the chips offer no right or no wrong address');
  return { right: parts.right, wrong, hostId: ref.nodeId };
}

/** The chip that shows this address. */
const chipOf = (page: Page, address: string) =>
  page.getByTestId(X.settings).locator(`[data-address="${address}"]`);

async function solveHost(page: Page) {
  await chipOf(page, hostChips().right).click();
  await check(page, true);
}

/** Put a reference solution into the form by hand, one setting after another. */
async function typeReference(page: Page, changes: readonly SettingChange[]) {
  for (const change of changes) {
    const id = settingTestId(refOf(change));
    switch (change.kind) {
      case 'host-ip':
        await page.getByTestId(`${id}-input`).fill(change.ip ?? '');
        break;
      case 'iface-address':
        await page.getByTestId(`${id}-input`).fill(change.ipAddress);
        break;
      case 'link-state': {
        const toggle = page.getByTestId(`${id}-toggle`);
        const want = String(change.state === 'up');
        if ((await toggle.getAttribute('aria-checked')) !== want) await toggle.click();
        break;
      }
      case 'port-vlan':
        if (change.accessVlan === undefined) throw new Error('a trunk is not typed here');
        await page.getByTestId(`${id}-vlan-input`).fill(String(change.accessVlan));
        break;
      case 'ospf-cost':
        await page.getByTestId(`${id}-input`).fill(String(change.cost));
        break;
      default:
        throw new Error(`this helper does not type a ${change.kind}`);
    }
  }
}

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  /** TC-513 — the gallery leads to the hub, and a level's button to its first exercise. */
  test(
    'the gallery card opens the hub, and "start level 1" opens an exercise',
    { tag: '@smoke' },
    async ({ page }) => {
      await page.goto('/#/');
      await page.getByTestId(X.galleryCard).click();
      for (const level of [1, 2, 3]) await expect(page.getByTestId(X.level(level))).toBeVisible();
      // A level with no exercises is not offered (REQ-624).
      await expect(page.getByTestId(X.level(4))).toHaveCount(0);
      // Nothing done yet: the sentence says so instead of showing an empty score.
      await expect(page.getByTestId(X.levelStatus(1))).toHaveText(
        explain(levelSummary([], 1), 'ja'),
      );

      await page.getByTestId(X.start(1)).click();
      await expect(page.getByTestId(X.panel)).toHaveAttribute(
        'data-exercise-id',
        buildPool(1)[0] ?? '',
      );
      await expect(page.getByTestId(X.diagram)).toBeVisible();
      await expect(page.getByTestId(X.check)).toBeVisible();
    },
  );

  /** TC-524 — a level without exercises is not offered (REQ-624); level 3 is not shown as cleared. */
  test('level 4 is not offered, and level 3 is not shown as cleared', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/exercises');
    await expect(page.getByTestId(X.level(4))).toHaveCount(0);
    await expect(page.getByTestId(X.start(4))).toHaveCount(0);
    for (const level of [3] as const) {
      await expect(page.getByTestId(X.levelStatus(level))).toHaveText(
        explain(levelSummary([], level), 'ja'),
      );
    }
  });

  /**
   * TC-514 — one exercise from brief to pass: the goals, a Check that says
   * which goal is not met and why, a wrong address that still fails, a right
   * one that passes, and the attempt counted on the hub.
   */
  test('an exercise is checked by running it: wrong stays wrong, right passes, and it is recorded', async ({
    page,
    demoPage,
  }) => {
    const { checks, title, brief, task, rule } = exercise(HOST);
    const { right, wrong, hostId } = hostChips();
    const failing = `reach-${hostId}-srv`;
    await open(page, demoPage, HOST);

    await expect(page.getByTestId(X.brief)).toContainText(title.ja);
    // TC-591 — one instruction line and one rule line; the story is behind a closed toggle.
    await expect(page.getByTestId('exercise-task')).toHaveText(task?.ja ?? '');
    await expect(page.getByTestId('exercise-rule')).toHaveText(rule?.ja ?? '');
    await expect(page.getByTestId('exercise-story')).toBeHidden();
    await page.getByTestId('exercise-more').locator('summary').click();
    await expect(page.getByTestId('exercise-story')).toHaveText(brief.ja);
    await page.getByTestId('exercise-more').locator('summary').click();
    // TC-587 — said before the first Check: this one counts on the first Check only.
    await expect(page.getByTestId('exercise-count-rule')).toContainText(
      '1 回目の「たしかめる」で解けたときだけ数えます。',
    );
    // TC-671 — and beside it, that opening it again gives another exercise.
    await expect(page.getByTestId('exercise-count-rule')).toContainText(
      'やり直すと、べつの問題が出ます。',
    );
    // Before any Check a goal is neither met nor missed.
    for (const goal of checks) {
      await expect(page.getByTestId(X.goal(goal.id))).toHaveAttribute('data-mark', 'neutral');
    }

    // No hint is offered before a first try (TC-545).
    await expect(page.getByTestId(X.hint)).toHaveCount(0);

    // TC-663 — Check with nothing changed judges nothing and spends nothing.
    await page.getByTestId(X.check).click();
    await expect(page.getByTestId('exercise-check-refused')).toContainText(
      'まだ何も変えていません。',
    );
    await expect(page.getByTestId(X.result)).not.toHaveAttribute('data-passed');

    // An address on a network nobody is on: the page says which goal and why.
    await changeSomethingWrong(page);
    await check(page, false);
    // TC-545 — without scrolling: the one-line summary, the goal not met, the
    // setting to change, and the hint button beside Check.
    await expect(page.getByTestId(X.resultSummary)).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(X.resultGoal(failing))).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(X.chip(0))).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(X.actions).getByTestId(X.hint)).toBeInViewport({ ratio: 1 });
    // TC-587 — one Check has missed: the page says, before the next press, that a pass no longer counts.
    await expect(page.getByTestId(X.triesNote)).toContainText('何度かためして解けた');
    await expect(page.getByTestId(X.goal(failing))).toHaveAttribute('data-mark', 'not-yet');
    const missed = page.getByTestId(X.resultGoal(failing));
    await expect(missed).toHaveAttribute('data-passed', 'false');
    await expect(missed).toHaveAttribute('data-code', 'not-delivered');
    // The goal, and under it a reason in the learner's language.
    await expect(missed).toContainText(/[ぁ-ん]{2,}.*\n?.*[ぁ-ん]{2,}/);
    for (const goal of checks.filter((entry) => entry.id !== failing)) {
      await expect(page.getByTestId(X.goal(goal.id))).toHaveAttribute('data-mark', 'done');
    }
    await expect(page.getByTestId(X.next)).toHaveCount(0);

    // A wrong address is still wrong: nothing but the simulator decides.
    await chipOf(page, wrong).click();
    await expect(page.getByTestId(X.resultStale)).toBeVisible();
    await check(page, false);
    await expect(page.getByTestId(X.next)).toHaveCount(0);
    // TC-590 — the setting that was changed has its own way back, and the whole exercise has one beside Check.
    await expect(page.getByTestId(X.actions).getByTestId(X.reset)).toBeVisible();
    await page.getByTestId(`${settingTestId({ kind: 'host-ip', nodeId: hostId })}-undo`).click();
    await expect(page.getByTestId(X.reset)).toHaveCount(0);

    await chipOf(page, right).click();
    await check(page, true);
    await expect(page.getByTestId(X.resultSummary)).toContainText('できました');
    // TC-587 — it passes after the first Check missed, so it is recorded as a pass after several tries.
    await expect(page.getByTestId(X.resultDone)).toHaveAttribute('data-counted', 'tries');
    await expect(page.getByTestId(X.resultDone)).toContainText('何度かためして解けた');
    await expect(page.getByTestId(X.resultDone)).not.toContainText('答え');
    for (const goal of checks) {
      await expect(page.getByTestId(X.goal(goal.id))).toHaveAttribute('data-mark', 'done');
    }
    await expect(page.getByTestId(X.check)).toHaveCount(0);
    await expect(page.getByTestId(X.next)).toBeVisible();

    // The hub counts it, in the sentence it shows under the level.
    await demoPage.goto('/exercises');
    await expect(page.getByTestId(X.levelStatus(1))).toContainText('まだ 1 問');
    await expect(page.getByTestId(X.levelHeadline(1))).toHaveText('あと 4 問やると、判定できます');
    await demoPage.goto('/exercises/level/1');
    // Tried, and not among the exercises that count towards the level.
    await expect(page.getByTestId(X.kind('l1-host-address'))).toHaveAttribute('data-solved', '0');
    await expect(page.getByTestId(X.recent)).toContainText('何度かためして解けた');
  });

  /**
   * TC-546 — the diagram does not open the simulator's expert panels: a press
   * on a device shows nothing new, and a press on the unplugged cable plugs it
   * in, with the cable's card marked.
   */
  test('pressing the diagram opens no detail panel, and pressing the cable switches it', async ({
    page,
    demoPage,
  }) => {
    const CABLE = 'l1-cable-off~0';
    const { reference, start, nodeLabels } = exercise(CABLE);
    const [fix] = reference;
    if (fix?.kind !== 'link-state') throw new Error('the pinned cable exercise changed');
    const edge = start.edges.find((candidate) => candidate.id === fix.edgeId);
    if (!edge) throw new Error('the cable is not in the network');
    await open(page, demoPage, CABLE);

    const nodes = page.getByTestId(X.diagram).getByTestId(SEL.canvas.node);
    await expect(nodes.last()).toBeVisible();
    const names = (await nodes.allInnerTexts()).map((name) => name.replace(/\s+/g, ''));
    const centre = async (nodeId: string) => {
      const label = (nodeLabels?.[nodeId]?.ja ?? '').replace(/\s+/g, '');
      const index = names.findIndex((name) => name.includes(label));
      const shape = await nodes.nth(index).boundingBox();
      if (index === -1 || !shape) throw new Error(`device ${nodeId} is not drawn`);
      return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
    };
    const from = await centre(edge.source);
    const to = await centre(edge.target);

    await page.mouse.click(from.x, from.y);
    // eslint-disable-next-line netlab/no-fixed-waits-in-e2e -- asserts no detail panel opens within this window
    await page.waitForTimeout(300);
    await expect(page.getByTestId(SEL.nodeDetail.closePanel)).toHaveCount(0);

    const toggle = page.getByTestId(`${settingTestId(refOf(fix))}-toggle`);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toContainText('ぬけています');
    await expect(toggle).toContainText('押すと、つなぎます');
    await page.mouse.click((from.x + to.x) / 2, (from.y + to.y) / 2);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(toggle).toContainText('つながっています');
    await expect(page.getByTestId(settingTestId(refOf(fix)))).toHaveAttribute('data-pointed', '');
    await expect(page.getByTestId(SEL.nodeDetail.closePanel)).toHaveCount(0);
    await check(page, true);
  });

  /**
   * TC-612, TC-914 — where the unplugged cable shares a stretch of its drawn line with
   * a healthy one, a press there plugs in the unplugged one (it used to unplug
   * the other), and the page says what the press did.
   */
  test('a press where the red dotted cable runs along another cable plugs the dotted one in', async ({
    page,
    demoPage,
  }) => {
    const CABLE = 'l1-cable-off~6';
    const { reference, start } = exercise(CABLE);
    const [fix] = reference;
    if (fix?.kind !== 'link-state') throw new Error('the pinned cable exercise changed');
    // The cable of the PC put away stays out on purpose (TC-1472).
    const spare = start.edges.find(
      (edge) => edge.id !== fix.edgeId && edge.data?.state === 'down',
    )?.id;
    await open(page, demoPage, CABLE);
    await expect(
      page.getByTestId(X.diagram).locator(`[data-edge-id="${fix.edgeId}"]`),
    ).toHaveAttribute('data-edge-state', 'down');

    // Where the lines are drawn is the canvas's business: read off the picture
    // the point of another cable that lies closest to the unplugged one.
    const shared = await page.getByTestId(X.diagram).evaluate((diagram, downId) => {
      const boxes = [...diagram.querySelectorAll('[data-testid="topology-node"]')].map((node) =>
        node.getBoundingClientRect(),
      );
      const clear = (x: number, y: number) =>
        !boxes.some(
          (box) =>
            x >= box.left - 6 && x <= box.right + 6 && y >= box.top - 6 && y <= box.bottom + 26,
        );
      const lines = [...diagram.querySelectorAll<SVGGElement>('g.netlab-edge[data-edge-id]')].map(
        (group) => {
          const path = group.querySelector('path');
          const matrix = path?.getScreenCTM();
          const points: { x: number; y: number }[] = [];
          if (path && matrix) {
            const length = path.getTotalLength();
            for (let at = 0; at <= length; at += 3) {
              const point = path.getPointAtLength(at);
              points.push({
                x: point.x * matrix.a + point.y * matrix.c + matrix.e,
                y: point.x * matrix.b + point.y * matrix.d + matrix.f,
              });
            }
          }
          return { id: group.getAttribute('data-edge-id'), points };
        },
      );
      const down = lines.find((line) => line.id === downId);
      let best: { x: number; y: number; distance: number } | null = null;
      for (const point of (down?.points ?? []).filter((one) => clear(one.x, one.y))) {
        for (const line of lines) {
          if (line.id === downId) continue;
          for (const other of line.points) {
            const distance = Math.hypot(point.x - other.x, point.y - other.y);
            // The point ON THE OTHER cable: nearest to the healthy line, the dotted one beside it.
            if (best === null || distance < best.distance) best = { ...other, distance };
          }
        }
      }
      return best;
    }, fix.edgeId);
    if (!shared) throw new Error('the unplugged cable is not drawn');
    // The two lines really do run together there: well inside the band a press is taken in.
    expect(shared.distance).toBeLessThan(6);

    await page.mouse.click(shared.x, shared.y);
    await expect(page.getByTestId(X.cableSaid)).toHaveAttribute('data-state', 'up');
    await expect(page.getByTestId(X.cableSaid)).toContainText('つなぎました');
    const toggles = page.getByTestId(X.settings).getByRole('switch');
    for (const toggle of await toggles.all()) {
      const testId = (await toggle.getAttribute('data-testid')) ?? '';
      const isSpare =
        spare !== undefined &&
        testId === `${settingTestId({ kind: 'link-state', edgeId: spare })}-toggle`;
      await expect(toggle).toHaveAttribute('aria-checked', isSpare ? 'false' : 'true');
    }
    await check(page, true);
  });

  /**
   * TC-533 — the result can be watched: the packet the judgement was made on
   * is replayed on the diagram, until a setting changes.
   */
  test('"watch it on the diagram" replays the packet that was stopped', async ({
    page,
    demoPage,
  }) => {
    const { hostId } = hostChips();
    const failing = `reach-${hostId}-srv`;
    await open(page, demoPage, HOST);
    const packet = page.getByTestId(X.diagram).getByTestId(SEL.canvas.packet);
    await changeSomethingWrong(page);
    await check(page, false);
    // A miss replays its packet without a press (REQ-623, TC-3496); the button plays it again.
    await expect(packet).toBeVisible();
    await page.getByTestId(X.replay(failing)).click();
    await expect(packet).toBeVisible();

    // Another setting: the old packet no longer describes the network, and is not offered.
    await chipOf(page, hostChips().wrong).click();
    await expect(page.getByTestId(X.replay(failing))).toHaveCount(0);
    await expect(packet).toHaveCount(0);
  });

  /**
   * TC-534, TC-906 — the diagram is a picture of the network, not a second way to
   * change it: a device cannot be dragged somewhere else.
   */
  test('a device on the diagram cannot be dragged', async ({ page, demoPage }) => {
    await open(page, demoPage, HOST);
    const device = page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).first();
    await expect(device).toBeVisible();
    const before = await device.boundingBox();
    if (!before) throw new Error('the device is not drawn');
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + 200, before.y + 160, { steps: 8 });
    await page.mouse.up();
    const after = await device.boundingBox();
    expect(after?.x).toBeCloseTo(before.x, 0);
    expect(after?.y).toBeCloseTo(before.y, 0);
  });

  /** TC-515 — a hint says what it costs before it is opened, and the pass is recorded as helped. */
  test('opening a hint makes the pass "solved with help"', async ({ page, demoPage }) => {
    await open(page, demoPage, HOST);
    await changeSomethingWrong(page);
    await check(page, false);
    await expect(page.getByTestId(X.hintCost)).toContainText('ヒントを使って解けた');
    await page.getByTestId(X.hint).click();
    await expect(page.getByTestId(X.hintText(1))).toContainText(
      exercise(HOST).hints[0]?.text.ja ?? '-',
    );
    await expect(page.getByTestId(X.hintText(2))).toHaveCount(0);

    await solveHost(page);
    await expect(page.getByTestId(X.resultDone)).toContainText('ヒントを使って解けた');

    await demoPage.goto('/exercises/level/1');
    await expect(page.getByTestId(X.recent)).toContainText('ヒントを使って解けた');
    // Not among the exercises solved without help.
    await expect(page.getByTestId(X.kind('l1-host-address'))).toHaveAttribute('data-solved', '0');
  });

  /** TC-516 — giving up shows one way to solve it, and the exercise no longer counts as solved. */
  test('giving up shows the reference, and a pass after it is not counted', async ({
    page,
    demoPage,
  }) => {
    await open(page, demoPage, HOST);
    await page.getByTestId(X.giveUp).click();
    // Asked first: the answer is not shown by one stray press.
    await expect(page.getByTestId(X.reference)).toHaveCount(0);
    await page.getByTestId(X.giveUpYes).click();
    // TC-616: the answer names the address that is among the chips on screen.
    await expect(page.getByTestId(X.reference)).toContainText(hostChips().right);
    await expect(page.getByTestId(X.reference)).toContainText('数えません');

    await page.getByTestId(X.referenceApply).click();
    await check(page, true);
    await expect(page.getByTestId(X.resultDone)).toContainText('数えません');

    await demoPage.goto('/exercises/level/1');
    await expect(page.getByTestId(X.recent)).toContainText('答えを見た');
    await expect(page.getByTestId(X.kind('l1-host-address'))).toHaveAttribute('data-solved', '0');
  });

  /** TC-815 — a level 3 exercise: the given network misses its goals, the costs typed from the reference pass. */
  test('a level 3 cost exercise is solved by typing the costs', async ({ page, demoPage }) => {
    const id = 'l3-ospf-both-ways~0';
    const { reference, checks } = exercise(id);
    await open(page, demoPage, id);
    await expect(page.getByTestId('exercise-rule')).toContainText(
      'コストは、設定したルータから出る通信にだけ効く',
    );
    await changeSomethingWrong(page);
    await check(page, false);
    await page.getByTestId(X.reset).click();
    await typeReference(page, reference);
    await check(page, true);
    for (const goal of checks) {
      await expect(page.getByTestId(X.goal(goal.id))).toHaveAttribute('data-mark', 'done');
    }
  });

  /** TC-517 — a level 2 exercise of another kind, solved by typing into its form. */
  test('a switch exercise is solved through its form', async ({ page, demoPage }) => {
    const { checks, reference, allowed } = exercise(VLAN);
    await open(page, demoPage, VLAN);
    // One card per setting the exercise allows.
    for (const ref of allowed) await expect(page.getByTestId(settingTestId(ref))).toBeVisible();

    await changeSomethingWrong(page);
    await check(page, false);
    const apart = checks.filter((goal) => goal.kind === 'must-not-reach');
    // Only the first goal not met is listed until the learner asks for the rest.
    await page.getByTestId(X.resultMore).click();
    // One port moved to a number of its own keeps that device apart, not the groups.
    const stillTogether = await Promise.all(
      apart.map((goal) => page.getByTestId(X.resultGoal(goal.id)).getAttribute('data-passed')),
    );
    expect(stillTogether).toContain('false');

    await typeReference(page, reference);
    await check(page, true);
    for (const goal of checks) {
      await expect(page.getByTestId(X.goal(goal.id))).toHaveAttribute('data-mark', 'done');
    }
  });

  /** TC-518 — a design is run only after it is chosen and its outcome predicted, and a wrong one says why. */
  test('a choose-a-design exercise asks for a prediction, runs the choice and explains a wrong one', async ({
    page,
    demoPage,
  }) => {
    const options = exercise(DESIGN).options ?? [];
    const wrong = options.find((option) => option.id === 'duplicate');
    const right = options.find((option) => option.id === 'fits');
    if (!wrong?.explain || !right) throw new Error('the pinned design exercise changed');
    await open(page, demoPage, DESIGN);
    await expect(page.getByTestId(X.settings)).toHaveCount(0);

    // Nothing chosen: Check asks for a choice instead of grading.
    await page.getByTestId(X.check).click();
    await expect(page.getByTestId(X.designNeeded)).toBeVisible();
    await expect(page.getByTestId(X.result)).not.toHaveAttribute('data-passed');

    // Chosen but not predicted: still not run. TC-617: the question is on screen
    // and the button says what a press will bring.
    await page.getByTestId(X.option(wrong.id)).click();
    await expect(page.getByTestId(X.predict('reach'))).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(X.check)).toHaveText('先に予想をえらぶ');
    await page.getByTestId(X.check).click();
    await expect(page.getByTestId(X.designNeeded)).toBeVisible();
    await expect(page.getByTestId(X.result)).not.toHaveAttribute('data-passed');

    await page.getByTestId(X.predict('reach')).click();
    await check(page, false);
    await expect(page.getByTestId(X.predictionOutcome)).toHaveAttribute('data-correct', 'false');
    await expect(page.getByTestId(X.optionExplain)).toHaveText(wrong.explain.ja);

    await page.getByTestId(X.option(right.id)).click();
    await page.getByTestId(X.predict('reach')).click();
    await check(page, true);
    await expect(page.getByTestId(X.predictionOutcome)).toHaveAttribute('data-correct', 'true');
  });

  /** TC-598, TC-600, TC-909, TC-1603 — an exercise missed and opened again from the app is another instance; a reload is the same one; the miss stays a miss. */
  test('opening an exercise again after a miss gives other values, and the miss still counts', async ({
    page,
    demoPage,
  }) => {
    await open(page, demoPage, HOST);
    await chipOf(page, hostChips().wrong).click();
    await check(page, false);
    await expect(page.getByTestId(X.triesNote)).toContainText(
      'やり直しても、この問題は「何度かためして解けた」のままです。次の問題でとり返せます。',
    );

    // A reload returns to the same problem (TC-1603); opening it again from a
    // link in the app is asking for it again, and gives another instance.
    await page.reload();
    const panel = page.getByTestId(X.panel);
    await expect(panel).toHaveAttribute('data-exercise-id', HOST);

    await demoPage.goto('/exercises/level/1');
    await expect(page.getByTestId(X.kind('l1-host-address'))).toHaveAttribute('data-solved', '0');
    await expect(page.getByTestId(X.recent)).toContainText('まだ解けていない');

    await page.getByTestId(X.recent).getByRole('link').first().click();
    await expect(panel).not.toHaveAttribute('data-exercise-id', HOST);
    await expect(panel).toHaveAttribute('data-exercise-id', /^l1-host-address~\d+$/);
    // The answer that would have worked there is not offered here.
    await expect(chipOf(page, hostChips().right)).toHaveCount(0);
  });

  /** TC-605 — the router exercise: choose the side, change your mind, fix it, one Check. */
  test('the side of a router is chosen before it can be changed, and can be changed until Check', async ({
    page,
    demoPage,
  }) => {
    const id = 'l1-router-address~0';
    const [wrong] = exercise(id).pickFirst?.faulty ?? [];
    if (wrong === undefined) throw new Error('the pinned exercise has no side to choose');
    const other = ['r1:lan', 'r1:far'].find((key) => key !== wrong) ?? '';
    await open(page, demoPage, id);
    await expect(page.getByTestId(X.suspectStep)).toContainText('側を えらんでください');
    await expect(page.getByTestId(X.chip(0))).toHaveCount(0);

    await page.getByTestId(X.suspect(other)).click();
    await expect(page.getByTestId(X.chip(0))).toBeVisible();
    await page.getByTestId(X.suspect(wrong)).click();
    await expect(page.getByTestId(X.suspect(other))).toBeVisible();
    const [fix] = exercise(id).reference;
    if (fix?.kind !== 'iface-address') throw new Error('the fix is not a router address');
    await page.getByTestId(`${settingTestId(refOf(fix))}-input`).fill(fix.ipAddress);
    await check(page, true);
    await expect(page.getByTestId(X.resultDone)).toHaveAttribute('data-counted', 'solved');
  });

  /** TC-601, TC-910 — a route whose next router is on the far side of the neighbour is not a pass. */
  test('a route to the far side of the neighbouring router is refused, with the rule and without the value', async ({
    page,
    demoPage,
  }) => {
    const id = 'l2-static-missing~0';
    const found = exercise(id);
    // The template lists the far-side route last among its wrong answers.
    const [unsound] = found.wrongAnswers?.at(-1) ?? [];
    if (unsound?.kind !== 'static-routes') throw new Error('no far-side route to try');
    const route = unsound.routes[unsound.routes.length - 1];
    if (!route) throw new Error('the far-side route is empty');
    await open(page, demoPage, id);
    const card = settingTestId(refOf(unsound));
    const row = unsound.routes.length - 1;
    await page.getByTestId(`${card}-add`).click();
    // Typed with a keyboard left in full-width mode (TC-614, TC-915).
    const wide = (text: string) =>
      text
        .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0xfee0))
        .replace(/\./g, '．')
        .replace(/\//g, '／');
    await page.getByTestId(`${card}-row-${row}-destination`).fill(wide(route.destination));
    await page.getByTestId(`${card}-row-${row}-nexthop`).fill(wide(route.nextHop));
    await expect(page.getByTestId(`${card}-row-${row}-nexthop`)).toHaveValue(route.nextHop);
    await check(page, false);
    const result = page.getByTestId(X.result);
    await expect(result).toContainText(
      '「次のルータ」は、となりのルータの「こちら側」のアドレスです。向こう側のアドレスでは届きません。',
    );
    // TC-618: "start over" takes the result off the screen.
    await page.getByTestId(X.reset).click();
    await expect(result).not.toHaveAttribute('data-passed');
    await expect(page.getByTestId(X.resultSummary)).toHaveCount(0);
  });

  /** TC-519 — the record is kept on the device: a reload does not lose it. */
  test('a reload keeps the recorded attempts', async ({ page, demoPage }) => {
    await open(page, demoPage, HOST);
    await solveHost(page);
    // A second exercise, opened and left: that is recorded too, but it is not
    // an attempt for the level until Check is pressed (TC-539).
    await open(page, demoPage, 'l1-host-blank~0');

    await demoPage.goto('/exercises');
    const status = page.getByTestId(X.levelStatus(1));
    await expect(status).toContainText('まだ 1 問');
    // The full rule is behind a toggle (TC-610): read, not seen.
    const before = (await status.textContent()) ?? '';

    await page.reload();
    await expect(page.getByTestId(X.levelStatus(1))).toHaveText(before);
    await demoPage.goto('/exercises/level/1');
    await expect(page.getByTestId(X.kind('l1-host-address'))).toHaveAttribute('data-solved', '1');
    await expect(page.getByTestId(X.recent)).toContainText('開いただけ');
  });
});

/**
 * TC-620, TC-621, TC-916, TC-917 — on the screens learners sit at, what there is to press is on
 * screen when the exercise opens: every address offered, every "this one is
 * wrong" button, above the bar that holds Check; and a note under a device at
 * the edge of the picture is not cut off.
 */
for (const size of [
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
]) {
  test.describe(`at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size, appLocale: 'ja' });

    /** Every one of `controls` is wholly on screen and above the Check bar. */
    async function allInView(page: Page, controls: ReturnType<Page['locator']>) {
      const bar = await page.getByTestId(X.actions).boundingBox();
      if (!bar) throw new Error('no Check bar');
      const count = await controls.count();
      expect(count).toBeGreaterThan(1);
      for (let index = 0; index < count; index += 1) {
        const box = await controls.nth(index).boundingBox();
        if (!box) throw new Error(`control ${index} is not drawn`);
        expect(box.y, `control ${index}: top`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `control ${index}: bottom`).toBeLessThanOrEqual(bar.y + 0.5);
      }
    }

    test('every address offered is on screen with the Check bar', async ({ page, demoPage }) => {
      await open(page, demoPage, 'l1-prefix-fit~1');
      await expect(page.getByTestId(X.chip(5))).toBeVisible();
      await allInView(page, page.getByTestId(X.settings).locator('[data-address]'));
    });

    test('every "this one is wrong" button is on screen with the Check bar', async ({
      page,
      demoPage,
    }) => {
      await open(page, demoPage, 'l1-which-pc~0');
      await allInView(page, page.getByTestId(X.settings).getByRole('button'));
      await open(page, demoPage, 'l1-router-address~0');
      await allInView(page, page.getByTestId(X.settings).getByRole('button'));
    });

    test('the VLAN number under a device at the right edge is not cut off', async ({
      page,
      demoPage,
    }) => {
      await open(page, demoPage, 'l2-vlan-access~0');
      const diagram = await page.getByTestId(X.diagram).boundingBox();
      if (!diagram) throw new Error('no diagram');
      const lines = page.getByTestId(X.diagram).getByTestId('topology-node-ip');
      await expect(lines.first()).toBeVisible();
      // The line holds the address and, as generated content, the VLAN number: how far it reaches.
      const reach = await lines.evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect();
          const over = element.scrollWidth - element.clientWidth;
          return { left: box.left - over, right: box.right + over };
        }),
      );
      expect(reach.length).toBeGreaterThan(2);
      for (const line of reach) {
        expect(line.right).toBeLessThanOrEqual(diagram.x + diagram.width);
        expect(line.left).toBeGreaterThanOrEqual(diagram.x);
      }
    });
  });
}

test.describe(() => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  /** TC-520 — the same exercise in English: its text, its goals and its device names. */
  test('an exercise is in one language at a time, and English names its devices in English', async ({
    page,
    demoPage,
  }) => {
    const { title, brief, task, nodeLabels, hints } = exercise(HOST);
    await open(page, demoPage, HOST);

    await expect(page.getByTestId(X.brief)).toContainText(title.en);
    await expect(page.getByTestId(X.brief)).toContainText(task?.en ?? '');
    await page.getByTestId('exercise-more').locator('summary').click();
    await expect(page.getByTestId(X.brief)).toContainText(brief.en);
    await expect(page.getByTestId(X.check)).toHaveText('Check');
    const names = await page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).allInnerTexts();
    for (const label of Object.values(nodeLabels ?? {})) {
      expect(names.some((name) => name.replace(/\s+/g, ' ').includes(label.en))).toBe(true);
    }
    await expect(page.getByTestId(X.panel)).not.toContainText(/[ぁ-んァ-ヶ]/);

    await changeSomethingWrong(page);
    await check(page, false);
    await page.getByTestId(X.hint).click();
    await expect(page.getByTestId(X.hintText(1))).toContainText(hints[0]?.text.en ?? '-');
    await solveHost(page);
    await expect(page.getByTestId(X.resultSummary)).toContainText('It works');
    await expect(page.getByTestId(X.resultDone)).toContainText('solved with help');

    await demoPage.goto('/exercises');
    await expect(page.getByTestId(X.levelStatus(1))).toContainText(
      'You have pressed Check on 1 exercise',
    );
  });
});

test.describe('placement and the record', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  /**
   * TC-522 — placement ends, whatever the first answer, within its eight
   * exercises, and says where to start.
   */
  for (const answer of ['no', 'yes'] as const) {
    test(`placement after "${answer}" ends with a result when every exercise is skipped`, async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto('/exercises/placement');
      await expect(page.getByTestId(X.placementQuestion)).toBeVisible();
      await page.getByTestId(X.placementAnswer(answer)).click();

      const seen: string[] = [];
      for (let turn = 0; turn < 9; turn += 1) {
        await expect(
          page.getByTestId(X.placementResult).or(page.getByTestId(X.skip)),
        ).toBeVisible();
        if ((await page.getByTestId(X.placementResult).count()) > 0) break;
        seen.push((await page.getByTestId(X.panel).getAttribute('data-exercise-id')) ?? '');
        await page.getByTestId(X.skip).click();
      }

      await expect(page.getByTestId(X.placementResult)).toHaveAttribute('data-level', '0');
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.length).toBeLessThanOrEqual(8);
      // No exercise is asked twice.
      expect(new Set(seen).size).toBe(seen.length);

      await page.getByTestId(X.placementStart).click();
      await expect(page.getByTestId(X.level(1))).toBeVisible();
      // The hub remembers the outcome.
      await demoPage.goto('/exercises');
      await expect(page.getByTestId(X.placementLink)).toHaveText('Check my level again');
    });
  }

  /** TC-522 — two level 1 exercises solved without help move the learner up, and the result says so. */
  test('placement moves up after both level 1 exercises are solved, and reports level 1', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/exercises/placement');
    await page.getByTestId(X.placementAnswer('no')).click();

    const asked: Exercise[] = [];
    for (let turn = 0; turn < 2; turn += 1) {
      await expect(page.getByTestId(X.check)).toBeVisible();
      const current = exercise(
        (await page.getByTestId(X.panel).getAttribute('data-exercise-id')) ?? '',
      );
      asked.push(current);
      expect(current.level).toBe(1);
      await typeReference(page, current.reference);
      await check(page, true);
      await page.getByTestId(X.next).click();
      await expect(page.getByTestId(X.panel)).not.toHaveAttribute('data-exercise-id', current.id);
    }
    // Two different kinds of task, so one trick does not place a learner (TC-543).
    expect(new Set(asked.map((entry) => entry.templateId)).size).toBe(2);
    expect(new Set(asked.map((entry) => entry.kind)).size).toBe(2);

    // Now level 2: left unsolved, placement stops and reports the level that was solved.
    for (let turn = 0; turn < 2; turn += 1) {
      const id = (await page.getByTestId(X.panel).getAttribute('data-exercise-id')) ?? '';
      expect(exercise(id).level).toBe(2);
      await page.getByTestId(X.skip).click();
      await expect(page.getByTestId(X.placementResult).or(page.getByTestId(X.panel))).toBeVisible();
      if ((await page.getByTestId(X.placementResult).count()) > 0) break;
      await expect(page.getByTestId(X.panel)).not.toHaveAttribute('data-exercise-id', id);
    }
    await expect(page.getByTestId(X.placementResult)).toHaveAttribute('data-level', '1');
    // Two exercises are a first look: the learner starts at the level they managed, not past it.
    await expect(page.getByTestId(X.placementResult)).toContainText(
      'Start with the level 1 exercises',
    );
    await expect(page.getByTestId(X.placementStart)).toHaveText('Go to level 1');
  });

  /**
   * TC-523 — the record can be taken away as a file, and the file is the record.
   * TC-532 — and that is the only way it leaves: the page reads its own files
   * and sends nothing anywhere.
   */
  test('the report downloads the record as JSON that parses', async ({
    page,
    demoPage,
    baseURL,
  }) => {
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const local = /^(blob|data):/.test(request.url()) || request.url().startsWith(baseURL ?? '-');
      if (!local || request.method() !== 'GET') {
        elsewhere.push(`${request.method()} ${request.url()}`);
      }
    });
    await open(page, demoPage, HOST);
    await solveHost(page);

    await demoPage.goto('/exercises/report');
    await expect(page.getByTestId(X.reportExport)).toContainText('1 attempt is recorded');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId(X.reportDownload).click(),
    ]);
    expect(download.suggestedFilename()).toBe('netlab-exercises.json');
    const file = await download.path();
    const record = JSON.parse(await readFile(file, 'utf8')) as {
      version: number;
      attempts: { exerciseId: string; outcome: string; checkPresses: number }[];
    };
    // Version 2: the file carries the course, the tests and the reviews too (REQ-757).
    expect(record.version).toBe(2);
    expect(record.attempts).toHaveLength(1);
    expect(record.attempts[0]).toMatchObject({
      exerciseId: HOST,
      outcome: 'passed',
      checkPresses: 1,
      hintsUsed: 0,
      revealed: false,
    });
    expect(elsewhere, 'requests that are not a read of the app itself').toEqual([]);
  });

  /** TC-523 — copying says whether it worked; where the browser allows reading it back, it is the record. */
  test('the report copies the record, and says so', async ({ page, demoPage, browserName }) => {
    test.skip(
      browserName !== 'chromium',
      'only Chromium lets a test grant clipboard access and read the clipboard back',
    );
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, demoPage, HOST);
    await solveHost(page);

    await demoPage.goto('/exercises/report');
    await page.getByTestId(X.reportCopy).click();
    await expect(page.getByTestId(X.reportCopyStatus)).toContainText('Copied');
    const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as {
      attempts: { exerciseId: string }[];
    };
    expect(copied.attempts.map((attempt) => attempt.exerciseId)).toEqual([HOST]);
  });

  /**
   * TC-537 — before and after studying, as one journey: four exercises, the
   * lessons for what was missed, four other exercises of the same kinds, and
   * the two counts side by side. The "before" set does not count for the level.
   */
  test('measuring before and after gives two different sets of the same kinds and compares them', async ({
    page,
    demoPage,
  }) => {
    test.setTimeout(120_000);
    await demoPage.goto('/exercises/level/1');
    await page.getByTestId(X.cycleStart).click();

    const sets: Record<'before' | 'after', string[]> = { before: [], after: [] };
    const workThrough = async (set: 'before' | 'after', solveFirst: boolean) => {
      for (let place = 1; place <= 4; place += 1) {
        await expect(page.getByTestId(X.cycleProgress)).toContainText(`${place} of 4`);
        const id = (await page.getByTestId(X.panel).getAttribute('data-exercise-id')) ?? '';
        sets[set].push(id);
        if (solveFirst && place === 1) {
          await typeReference(page, exercise(id).reference);
          await check(page, true);
          await page.getByTestId(X.next).click();
        } else {
          await page.getByTestId(X.skip).click();
        }
      }
    };

    await workThrough('before', true);
    // Back on the level page: what was solved, the lessons for the rest, and the way on.
    await expect(page.getByTestId(X.cycleBefore)).toContainText('you solved 1 of 4');
    await expect(page.getByTestId(X.cycle).getByTestId(X.lessons)).toBeVisible();
    await page.getByTestId(X.cycleAgain).click();

    await workThrough('after', false);
    await expect(page.getByTestId(X.cycleResult)).toContainText(
      'Before studying: 1 of 4 solved without help. After: 0 of 4.',
    );

    const kinds = (ids: string[]) => ids.map((id) => exercise(id).templateId);
    expect(new Set([...sets.before, ...sets.after]).size, 'eight different exercises').toBe(8);
    expect(kinds(sets.after)).toEqual(kinds(sets.before));

    // The "before" set never counts towards the level, and the four "after"
    // exercises were passed over without a Check, so nothing counts yet.
    await demoPage.goto('/exercises');
    await expect(page.getByTestId(X.levelStatus(1))).toContainText(
      'You have pressed Check on 0 exercises',
    );
    await demoPage.goto('/exercises/report');
    await expect(page.getByTestId(X.reportExport)).toContainText('8 attempts');
  });

  /**
   * TC-535 — a browser that will not store the record: every page says so, the
   * exercise can still be done, and the record lasts until the page is closed.
   */
  test('without storage an exercise can still be solved, and the pages say the record is not kept', async ({
    page,
    demoPage,
  }) => {
    await page.addInitScript(() => {
      const refuse = (method: 'getItem' | 'setItem' | 'removeItem') => {
        const original = Storage.prototype[method] as (...args: string[]) => unknown;
        Storage.prototype[method] = function (this: Storage, ...args: string[]) {
          if ((args[0] ?? '').startsWith('netlab-exercises')) throw new Error('storage refused');
          return original.apply(this, args);
        } as never;
      };
      refuse('getItem');
      refuse('setItem');
      refuse('removeItem');
    });
    await open(page, demoPage, HOST);
    await expect(page.getByTestId(X.storageNotice)).toContainText('cannot save your record');
    await solveHost(page);

    for (const path of ['/exercises', '/exercises/level/1', '/exercises/report']) {
      await demoPage.goto(path);
      await expect(page.getByTestId(X.storageNotice)).toBeVisible();
    }
    // Kept for as long as the page is open…
    await demoPage.goto('/exercises');
    await expect(page.getByTestId(X.levelStatus(1))).toContainText(
      'You have pressed Check on 1 exercise',
    );
    // …and gone with it.
    await page.reload();
    await expect(page.getByTestId(X.levelStatus(1))).toContainText(
      'You have pressed Check on 0 exercises',
    );
  });

  /** TC-523 — clearing asks first, and then the record is gone. */
  test('the report clears the record only after a yes', async ({ page, demoPage }) => {
    await open(page, demoPage, HOST);
    await solveHost(page);
    await demoPage.goto('/exercises/report');
    await page.getByTestId(X.reportClear).click();
    await expect(page.getByTestId(X.reportExport)).toContainText('1 attempt is recorded');
    await page.getByTestId(X.reportClearYes).click();
    await expect(page.getByTestId(X.reportExport)).toContainText('0 attempts');
    await page.reload();
    await expect(page.getByTestId(X.reportExport)).toContainText('0 attempts');
  });
});

/**
 * TC-521, TC-900 — a device's name stays inside its box on the diagram. The library
 * draws a name on one line, and 「教室のパソコン」 ran out of the box.
 */
for (const [id, locale] of [
  [HOST, 'ja'],
  [VLAN, 'ja'],
  [VLAN, 'en'],
  ['l2-static-missing~2', 'en'],
] as const) {
  test.describe(() => {
    test.use({ appLocale: locale, viewportPreset: 'desktop' });

    test(`on ${id} in ${locale} every device name is inside its box`, async ({
      page,
      demoPage,
    }) => {
      await open(page, demoPage, id);
      const nodes = page.getByTestId(X.diagram).getByTestId(SEL.canvas.node);
      await expect(nodes).toHaveCount(exercise(id).start.nodes.length);
      // The canvas keeps a device hidden until it has measured and placed it.
      await expect(nodes.last()).toBeVisible();
      const names = await nodes.evaluateAll((boxes) =>
        boxes.flatMap((box) => {
          const frame = box.getBoundingClientRect();
          const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          const found: { name: string; inside: boolean }[] = [];
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            // The address under a host is drawn below the box on purpose, and
            // the letter in the device's symbol is not its name.
            if (text.parentElement?.closest('[data-testid="topology-node-ip"]')) continue;
            const symbol = text.parentElement?.closest('svg');
            if (symbol && box.contains(symbol)) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            found.push({
              name: text.textContent ?? '',
              inside: [...range.getClientRects()].every(
                (rect) =>
                  rect.left >= frame.left - 0.5 &&
                  rect.right <= frame.right + 0.5 &&
                  rect.top >= frame.top - 0.5 &&
                  rect.bottom <= frame.bottom + 0.5,
              ),
            });
          }
          return found;
        }),
      );
      // Every device's name was measured: the list below is not empty by accident.
      expect(names.map((entry) => entry.name).sort()).toEqual(
        Object.values(exercise(id).nodeLabels ?? {})
          .map((label) => label[locale])
          .sort(),
      );
      expect(
        names.filter((entry) => !entry.inside).map((entry) => entry.name),
        'names drawn outside their device box',
      ).toEqual([]);
      // Two lines of name do not make one device taller than another.
      const heights = await nodes.evaluateAll((boxes) =>
        boxes.map((box) => Math.round((box as HTMLElement).offsetHeight)),
      );
      expect(new Set(heights).size, `device box heights ${heights.join(', ')}`).toBe(1);
    });
  });
}
