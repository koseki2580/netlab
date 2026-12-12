import { expect, test } from './fixtures/harness';
import { showStpElection } from './stpElection';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/** Lesson-local test ids; the shared selector file belongs to another change. */
const STP = {
  blockedLink: 'stp-blocked-link',
  priority: (switchId: string) => `stp-priority-${switchId}`,
  disablePort: (portId: string) => `stp-disable-port-${portId}`,
} as const;

/**
 * The spanning-tree lesson names the link it blocks, opens without a ping the
 * learner did not send, and follows a re-election when a priority changes.
 */
test(
  'the spanning-tree lesson opens idle and names the blocked link once the election is shown',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/stp');
    await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
    await showStpElection(page);

    await expect(page.getByTestId(STP.blockedLink)).toHaveText('Blocked link: Switch B – Switch C');
    // Nothing has been sent yet, so there is no trace status to report.
    await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveCount(0);
    await expect(page.getByTestId(SEL.stp.tracePath)).toHaveText('No trace yet');
  },
);

test('re-electing the root moves the blocked link', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/stp');
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  await page.getByTestId(STP.priority('switch-c')).selectOption('0');
  await showStpElection(page);
  await expect(page.getByTestId(STP.blockedLink)).toHaveText('Blocked link: Switch A – Switch B');

  // TC-211 — and traffic follows the new tree: A → B detours through C rather
  // than crossing the segment now blocked at Switch B's end and dying there.
  await page.getByTestId(SEL.stp.ping('ab')).click();
  await expect(page.getByTestId(SEL.stp.traceStatus)).toHaveText('Trace status: delivered');
  await expect(page.getByTestId(SEL.stp.blockedSegment)).toHaveText('Blocked segment used: no');
});

test('a port checkbox is named by the devices it joins', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/stp');
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  const hostPort = page.locator('label', { has: page.getByTestId(STP.disablePort('ah')) });
  await expect(hostPort).toHaveText('Switch A → Host A');
});
