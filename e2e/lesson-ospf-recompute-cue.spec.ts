import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'desktop' });

/** Lesson-local test ids. */
const OSPF = {
  failLink: 'ospf-fail-link',
  cue: 'ospf-recompute-cue',
  routeTab: (routerId: string) => `ospf-route-tab-${routerId}`,
  changed: (routerId: string) => `ospf-route-tab-changed-${routerId}`,
  routeRow: (destination: string) => `ospf-route-row-${destination}`,
} as const;

const ROUTERS = ['r1', 'r2', 'r3', 'r4'] as const;

/**
 * TC-299 — failing the link says that every router recomputed, and marks the
 * tabs whose tables changed.
 *
 * R1's tab is the one open, so the learner saw R1's table change and nothing
 * that said R2's and R4's had changed too.
 */
test('failing the OSPF link points the learner at the other routers’ tables', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/routing/ospf-convergence');
  await demoPage.dismissBrief();
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

  await expect(page.getByTestId(OSPF.cue)).toHaveCount(0);
  for (const router of ROUTERS) await expect(page.getByTestId(OSPF.changed(router))).toHaveCount(0);

  await page.getByTestId(OSPF.failLink).click();
  await expect(page.getByTestId(OSPF.cue)).toBeVisible();
  await expect(page.getByTestId(OSPF.cue)).toContainText('every router recomputed its routes');
  await expect(page.getByTestId(OSPF.cue)).toContainText('R2 and R4 tabs');
  // Every router had a route to the failed link's own network.
  for (const router of ROUTERS) await expect(page.getByTestId(OSPF.changed(router))).toBeVisible();
  await expect(page.getByTestId(OSPF.routeTab('r2'))).toHaveText('R2');

  // The tables the cue sends the learner to read as they did.
  await page.getByTestId(OSPF.routeTab('r2')).click();
  const r2 = page.getByTestId(OSPF.routeRow('10.4.0.0/24'));
  await expect(r2).toContainText('10.0.12.1');
  await expect(r2.locator('td').last()).toHaveText('6');
  await expect(page.getByTestId(OSPF.routeRow('10.0.24.0/30'))).toHaveCount(0);
  await page.getByTestId(OSPF.routeTab('r4')).click();
  const r4 = page.getByTestId(OSPF.routeRow('10.1.0.0/24'));
  await expect(r4).toContainText('10.0.34.1');
  await expect(r4.locator('td').last()).toHaveText('3');

  // Restoring the link puts the tables back; nothing is left to point at.
  await page.getByTestId(OSPF.failLink).click();
  await expect(page.getByTestId(OSPF.cue)).toHaveCount(0);
  for (const router of ROUTERS) await expect(page.getByTestId(OSPF.changed(router))).toHaveCount(0);
});

test.describe(() => {
  test.use({ appLocale: 'ja' });

  test('the cue and the marks are in Japanese for a Japanese learner', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/ospf-convergence');
    await demoPage.dismissBrief();

    await page.getByTestId(OSPF.failLink).click();
    await expect(page.getByTestId(OSPF.cue)).toContainText(
      'すべてのルータが経路を計算し直しました',
    );
    await expect(page.getByTestId(OSPF.cue)).toContainText('R2 と R4 のタブ');
    await expect(page.getByTestId(OSPF.changed('r2'))).toHaveAttribute('aria-label', '変化あり');
  });
});

/** REQ-449 — the first challenge is reached by what the engine did: a probe on the backup path. */
test('TC-2887: the challenges show from the start; failing the link and probing reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/routing/ospf-convergence');
  await demoPage.dismissBrief();
  await expect(page.getByTestId('challenges')).toBeVisible();
  await page.getByTestId('ospf-send-probe').click();
  const first = page.getByTestId('challenge-backup-path');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-backup-path-hint')).toHaveCount(0);
  await page.getByTestId('challenge-backup-path-hint-button').click();
  await expect(page.getByTestId('challenge-backup-path-hint')).toBeVisible();
  // Failing the link alone sends nothing.
  await page.getByTestId(OSPF.failLink).click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ospf-send-probe').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-backup-path-why')).toContainText(
    'C1 → R1 → R3 → R4 → C2',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

/** REQ-449 — with every link up, R3 must win on cost alone: at equal totals R1 keeps both next hops. */
test('TC-3067: cost 3 toward R2 only ties the paths; cost 5 makes R3 R1’s only next hop', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/routing/ospf-convergence');
  await demoPage.dismissBrief();
  const goal = page.getByTestId('challenge-via-r3-links-up');
  await expect(goal).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ospf-r1-cost').selectOption('3');
  await page.getByTestId('ospf-send-probe').click();
  await expect(page.getByTestId('ospf-route-current')).toContainText('C1 → R1');
  await expect(goal).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ospf-r1-cost').selectOption('5');
  await page.getByTestId('ospf-send-probe').click();
  await expect(goal).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-via-r3-links-up-why')).toContainText(
    'the path through R2 adds up to 7',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
