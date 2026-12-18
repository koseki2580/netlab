import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-385, REQ-725 — spine-leaf fabrics: predict how many flows a failed spine moves, then fail more (TC-1892, TC-3102, TC-3726). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Answer the flow question and wait for its verdict. */
async function predictMoved(page: Page, moved: number) {
  await page.getByTestId(`sl-guess-moved-${moved}`).click();
  await page.getByTestId('sl-send').click();
  await expect(page.getByTestId('sl-verdict')).toBeVisible();
}

test('TC-3726: with S2 failed, modulo-N moves 9 of 12 flows and hash-threshold 4; the flow table waits for the flows', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/spine-leaf');
  await expect(page.getByTestId('sl-send')).toBeDisabled();
  await expect(page.getByTestId('sl-flow-table')).toHaveCount(0);
  await expect(page.getByTestId('sl-fail-2')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('sl-guess-moved-3').click();
  await page.getByTestId('sl-send').click();
  if ((await page.getByTestId('sl-flows-packet').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('sl-verdict')).toHaveCount(0);
    await expect(page.getByTestId('sl-flow-table')).toHaveCount(0);
  }
  const verdict = page.getByTestId('sl-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'false');
  await expect(verdict).toContainText('12 本中 9 本');
  await expect(verdict).toContainText('(N − 1)/N');
  await expect(page.getByTestId('sl-flow-table')).toHaveAttribute('data-moved', '9');
  await expect(page.getByTestId('sl-guess-moved-9')).toContainText('✓');

  await page.getByTestId('sl-again').click();
  await expect(page.getByTestId('sl-flow-table')).toHaveCount(0);
  await page.getByTestId('sl-hash-threshold').click();
  await predictMoved(page, 4);
  await expect(verdict).toHaveAttribute('data-right', 'true');
  await expect(verdict).toContainText('1/4〜1/2');
  await expect(page.getByTestId('sl-flow-table')).toHaveAttribute('data-moved', '4');

  await page.getByTestId('sl-again').click();
  await page.getByTestId('sl-fail-1').click();
  await predictMoved(page, 4);
  await expect(verdict).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('sl-flow-table')).toHaveAttribute('data-moved', '6');
});

test('TC-1892: after the question, failing one spine of four leaves 75 % and three hops; all down cuts the leaves off', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/spine-leaf');
  await expect(page.getByTestId('sl-fabric')).toHaveCount(0);
  await predictMoved(page, 9);
  await page.getByTestId('sl-spine-2').click();
  await expect(page.getByTestId('sl-uplink')).toHaveText('300 Gbit/s (75 %)');
  await expect(page.getByTestId('sl-hops')).toHaveText('3');
  await expect(page.getByTestId('sl-ratio')).toHaveText('4 : 1');
  await expect(page.getByTestId('sl-links')).toHaveText('32');
  await page.getByTestId('sl-spine-2').click();
  await expect(page.getByTestId('sl-ratio')).toHaveText('3 : 1');
  for (const spine of [1, 2, 3, 4]) await page.getByTestId(`sl-spine-${spine}`).click();
  await expect(page.getByTestId('sl-hops')).toHaveText('なし（切れる）');
});

test('TC-3102: with one spine down, five spines in all reach 3 : 1 after an estimate, and the challenge is reached', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/spine-leaf');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await predictMoved(page, 9);

  const first = page.getByTestId('challenge-one-down-3-to-1');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-one-down-3-to-1-hint')).toHaveCount(0);
  await page.getByTestId('challenge-one-down-3-to-1-hint-button').click();
  await expect(page.getByTestId('challenge-one-down-3-to-1-hint')).toBeVisible();
  await page.getByTestId('challenge-one-down-3-to-1-estimate-input').fill('4');
  await page.getByTestId('challenge-one-down-3-to-1-estimate-set').click();

  // Changing the spine count repairs every spine; then fail one.
  await page.getByTestId('sl-spines').fill('5');
  await page.getByTestId('sl-spine-1').click();
  await expect(page.getByTestId('sl-ratio')).toHaveText('3 : 1');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-one-down-3-to-1-why')).toBeVisible();
  await expect(page.getByTestId('challenge-one-down-3-to-1-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
