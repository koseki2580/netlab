import { expect, test } from './fixtures/harness';
import { showStpElection } from './stpElection';

test.use({ viewportPreset: 'wide' });

/** Lesson-local test ids. */
const STP = {
  caption: 'stp-caption',
  priority: (switchId: string) => `stp-priority-${switchId}`,
  portCost: (portId: string) => `stp-port-cost-${portId}`,
  rootBridge: 'stp-root-bridge',
  loopDanger: 'stp-loop-danger',
} as const;

/**
 * TC-3242 — the brief over the canvas follows the root the learner elects,
 * and the root path costs the goal explanations compare are on screen.
 *
 * With Switch B made root the diagram blocked A–C and the sidebar named B,
 * while the brief still said Switch A was root and B–C was blocked; and the
 * goal's "both ends are 19 from the root" named a number shown nowhere.
 */
test('the brief names the elected root and blocked link, and each port shows its cost', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/stp');
  await showStpElection(page);
  const caption = page.getByTestId(STP.caption);
  await expect(caption).toContainText(
    'Root is Switch A, and spanning tree blocks the Switch B – Switch C link.',
  );
  await expect(page.getByTestId(STP.portCost('bc'))).toHaveText('root path cost 19');
  await expect(page.getByTestId(STP.portCost('ab'))).toHaveText('root path cost 0');

  await page.getByTestId(STP.priority('switch-b')).selectOption('0');
  await showStpElection(page);
  await expect(page.getByTestId(STP.rootBridge)).toContainText('Root bridge: 0/');
  await expect(caption).toContainText(
    'Root is Switch B, and spanning tree blocks the Switch A – Switch C link.',
  );
  await expect(caption).toContainText('Press A → C');
  await expect(caption).toContainText('traffic detours through Switch B');
  await expect(caption).not.toContainText('Switch B – Switch C');

  // B is the root: cost 0. Both ends of the blocked A–C link are one link away.
  await expect(page.getByTestId(STP.portCost('ba'))).toHaveText('root path cost 0');
  await expect(page.getByTestId(STP.portCost('bc'))).toHaveText('root path cost 0');
  await expect(page.getByTestId(STP.portCost('ac'))).toHaveText('root path cost 19');
  await expect(page.getByTestId(STP.portCost('ca'))).toHaveText('root path cost 19');
  await page.screenshot({ path: test.info().outputPath('stp-b-root.png') });
  await page.getByTestId(STP.portCost('ca')).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('stp-b-root-costs.png') });
});

/**
 * TC-3244 — the loop note describes what the triangle would do: a broadcast
 * circling forever, not one frame multiplying.
 */
test('the loop note says the broadcast circles forever with no TTL', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/stp');
  const note = page.getByTestId(STP.loopDanger);
  await expect(note).toContainText('would circle forever, one copy each way round');
  await expect(note).toContainText('no TTL');
  await expect(note).toContainText('Every host gets a fresh copy on each pass');
  await expect(note).not.toContainText('multiply');
});

test.describe(() => {
  test.use({ appLocale: 'ja' });

  /** TC-3243 — the same in Japanese. */
  test('the brief and the costs are in Japanese too', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/stp');
    await page.getByTestId(STP.priority('switch-b')).selectOption('0');
    await showStpElection(page);
    const caption = page.getByTestId(STP.caption);
    await expect(caption).toContainText(
      'ルートは Switch B で、スパニングツリーは Switch A – Switch C のリンクを遮断しています。',
    );
    await expect(caption).toContainText('Switch B を経由して迂回します');
    await expect(page.getByTestId(STP.portCost('ac'))).toHaveText('ルートパスコスト 19');
    await page.screenshot({ path: test.info().outputPath('stp-b-root-ja.png') });
  });
});
