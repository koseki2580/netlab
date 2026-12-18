import { expect, test } from './fixtures/harness';

/** REQ-411 — EIGRP's DUAL: predict the feasible successors, fail the successor, change C (TC-2158, TC-2159). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2158: B and D are feasible successors, C is not, and losing A switches to B with no queries', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/eigrp');
  await expect(page.getByTestId('eigrp-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('eigrp-fail')).toHaveCount(0);
  await page.getByTestId('eigrp-guess-bcd').click();
  await page.getByTestId('eigrp-reveal-button').click();
  await expect(page.getByTestId('eigrp-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('eigrp-reveal')).toHaveAttribute('data-fs', 'bd');
  const failover = page.getByTestId('eigrp-failover');
  await expect(failover).toHaveAttribute('data-state', 'passive');
  await expect(failover).toHaveAttribute('data-queried', '');
  await expect(failover).toHaveAttribute('data-new-successor', 'B');
  await expect(failover).toHaveAttribute('data-new-distance', '33');
  await page.getByTestId('eigrp-c-cost').fill('28');
  await expect(page.getByTestId('eigrp-whatif-result')).toHaveAttribute('data-fs', 'B,C,D');
});

test('TC-2159: without a feasible successor R1 queries C, X and Y, picks C at 36, and X’s loop is excluded', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/eigrp');
  await page.getByTestId('eigrp-guess-bd').click();
  await page.getByTestId('eigrp-reveal-button').click();
  await expect(page.getByTestId('eigrp-reveal')).toHaveAttribute('data-right', 'true');
  await page.getByTestId('eigrp-tab-no-fs').click();
  const failover = page.getByTestId('eigrp-failover');
  await expect(failover).toHaveAttribute('data-state', 'active');
  await expect(failover).toHaveAttribute('data-queried', 'C,X,Y');
  await expect(failover).toHaveAttribute('data-new-successor', 'C');
  await expect(failover).toHaveAttribute('data-new-distance', '36');
  await expect(page.getByTestId('eigrp-loop')).toHaveAttribute('data-path', 'R1>X>Y>R1');
});

test('TC-2961: after the reveal, C cost 29 reaches the first challenge and 30 does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/eigrp');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('eigrp-guess-bd').click();
  await page.getByTestId('eigrp-reveal-button').click();
  const first = page.getByTestId('challenge-highest-backup');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-highest-backup-hint')).toHaveCount(0);
  await page.getByTestId('challenge-highest-backup-hint-button').click();
  await expect(page.getByTestId('challenge-highest-backup-hint')).toBeVisible();
  await page.getByTestId('challenge-highest-backup-estimate-input').fill('25');
  await page.getByTestId('challenge-highest-backup-estimate-set').click();
  await page.getByTestId('eigrp-c-cost').fill('29');
  await expect(page.getByTestId('eigrp-whatif-result')).toHaveAttribute('data-fs', 'B,C,D');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-highest-backup-why')).toBeVisible();
  await expect(page.getByTestId('challenge-highest-backup-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2994: without the feasibility condition R1 switches to X at once and traffic loops; restoring brings back the learner’s tab', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/eigrp');
  await page.getByTestId('eigrp-guess-bd').click();
  await page.getByTestId('eigrp-reveal-button').click();
  // The learner's own tab, which comes back after the rule is restored.
  await page.getByTestId('eigrp-tab-with-fs').click();
  const id = 'rulebreak-eigrp-feasibility';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-faster`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('3 台のネイバー（C、X、Y）');
  await expect(page.getByTestId(`${id}-without`)).toContainText('R1 → X → Y → R1');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('3 回のクエリ');
  // The view the rule changes: the network without a feasible successor, labelled.
  await expect(page.getByTestId('eigrp-fail')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('eigrp-rule-off')).toContainText('規則なし');
  const failover = page.getByTestId('eigrp-failover');
  await expect(failover).toHaveAttribute('data-state', 'passive');
  await expect(failover).toHaveAttribute('data-queried', '');
  await expect(failover).toHaveAttribute('data-new-successor', 'X');
  await expect(failover).toHaveAttribute('data-new-distance', '35');
  await expect(failover).toHaveAttribute('data-path', 'R1>X>Y>R1');
  await expect(page.getByTestId('eigrp-tab-no-fs')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('eigrp-tab-with-fs')).toBeDisabled();
  await expect(page.getByTestId('eigrp-tab-no-fs')).toBeDisabled();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('eigrp-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('eigrp-tab-with-fs')).toHaveAttribute('aria-selected', 'true');
  await expect(failover).toHaveAttribute('data-new-successor', 'B');
  await expect(failover).toHaveAttribute('data-new-distance', '33');
});

test('TC-3748: after A fails and B takes over at 33, R1 keeps FD 30, so C stays out and D stays the backup; the active case resets the FD', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/eigrp');
  await page.getByTestId('eigrp-guess-bd').click();
  await page.getByTestId('eigrp-reveal-button').click();
  const failover = page.getByTestId('eigrp-failover');
  await expect(failover).toHaveAttribute('data-new-distance', '33');
  await expect(failover).toHaveAttribute('data-fd-after', '30');
  await expect(failover).toHaveAttribute('data-fs-after', 'D');
  await expect(failover).toContainText('パッシブのままなので、R1 の FD は新しい距離 33 ではなく');
  await page.getByTestId('eigrp-tab-no-fs').click();
  await expect(failover).toHaveAttribute('data-fd-after', '36');
  await expect(failover).toContainText('FD は新しい距離 36 にリセット');
});
