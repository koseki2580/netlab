import { expect, test } from './fixtures/harness';
import { showStpElection } from './stpElection';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/**
 * TC-113 — the spanning-tree lesson delivers the packet it describes.
 *
 * The lesson's own brief reads: "Press B → C: the blocked segment is not used;
 * traffic detours through Switch A." It detoured
 * through Switch A and stopped there, on Host A, dropped as "no route" — a
 * host that is neither the sender nor the destination. Switch A had no learned
 * entry for C and no rule about a destination two hops away, so it forwarded
 * to whichever neighbour was listed first.
 *
 * This asks for the arrival, because a trace that merely avoids the blocked
 * segment can do so by dying early — which is what it was doing.
 */
test('the spanning-tree lesson delivers B to C around the blocked segment', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/stp');
  await expect(page.getByTestId(SEL.app.root)).toBeVisible();
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  // The lesson opens idle; the learner sees the election, then sends the ping the brief describes.
  await showStpElection(page);
  await page.getByTestId(SEL.stp.ping('bc')).click();
  await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveText('Trace status: delivered');
  await expect(page.getByTestId(SEL.stp.blockedSegment)).toHaveText('Blocked segment used: no');
  // The detour is the lesson: the frame passes through the third switch on the
  // way, rather than crossing the segment spanning tree blocked.
  await expect(page.getByTestId(SEL.stp.tracePath)).toHaveText(
    'Host B → Switch B → Switch A → Switch C → Host C',
  );
});

/**
 * TC-114 — and every pair the lesson offers arrives, by the leg that leads
 * there. A → C had both problems at once: Switch A sent it to Switch B, from
 * where the only way on is the leg spanning tree blocked, so the ping the
 * learner presses to see the direct path instead demonstrated a dead end and
 * reported "Blocked segment used: yes" on a lesson about not using it.
 */
const PAIRS = [
  { id: 'ab', path: 'Host A → Switch A → Switch B → Host B' },
  { id: 'ac', path: 'Host A → Switch A → Switch C → Host C' },
  { id: 'bc', path: 'Host B → Switch B → Switch A → Switch C → Host C' },
];

test('every ping the spanning-tree lesson offers arrives', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/stp');
  await expect(page.getByTestId(SEL.app.root)).toBeVisible();
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  await showStpElection(page);
  for (const pair of PAIRS) {
    await test.step(`ping ${pair.id}`, async () => {
      await page.getByTestId(SEL.stp.ping(pair.id)).click();
      await expect(page.getByTestId(SEL.stp.tracePath)).toHaveText(pair.path);
      await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveText('Trace status: delivered');
      await expect(page.getByTestId(SEL.stp.blockedSegment)).toHaveText('Blocked segment used: no');
    });
  }
});

/** REQ-449 — the first challenge is reached by what the engine did: B → C straight, after a new root. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2875: the goals show from the start; making Switch B root sends B → C straight and reaches the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/stp');
    // The card is there before any ping (X5), and nothing is reached yet.
    const first = page.getByTestId('challenge-direct-bc');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await showStpElection(page);
    await page.getByTestId('stp-ping-bc').click();
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-direct-bc-hint')).toHaveCount(0);
    await page.getByTestId('challenge-direct-bc-hint-button').click();
    await expect(page.getByTestId('challenge-direct-bc-hint')).toBeVisible();
    await page.getByTestId('stp-priority-switch-b').selectOption('0');
    await showStpElection(page);
    await page.getByTestId('stp-ping-bc').click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-direct-bc-why')).toContainText(
      'Host B → Switch B → Switch C → Host C',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});
