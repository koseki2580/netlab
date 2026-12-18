import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-401, REQ-726 — PIM: predict, send, then compare the trees; each RP and RPF copy asks first (TC-2057, TC-2058, TC-3728). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Guess, send, and wait for the verdict of one predict-and-send card. */
async function ask(page: Page, prefix: string, question: string, option: string) {
  await page.getByTestId(`${prefix}-guess-${question}-${option}`).click();
  await page.getByTestId(`${prefix}-send`).click();
  const verdict = page.getByTestId(`${prefix}-verdict`);
  await expect(verdict).toBeVisible();
  return verdict;
}

test('TC-3728: no tree before a send; the RP on R4 asks who waits longest (R6, 11 ms); an RPF copy is judged after its trip', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(page.getByTestId('pim-send')).toBeVisible();
  await expect(page.getByTestId('pim-trees')).toHaveCount(0);
  await page.getByTestId('pim-guess-via-rp-r6').click();
  await page.getByTestId('pim-send').click();
  if ((await page.getByTestId('pim-flight-packet').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('pim-verdict')).toHaveCount(0);
  }
  await expect(page.getByTestId('pim-verdict')).toHaveAttribute('data-right', 'true');

  // Choosing an RP draws nothing until its question is answered and sent.
  await page.getByTestId('pim-rp-R4').click();
  await expect(page.getByTestId('pim-row-R6')).toHaveCount(0);
  const slow = await ask(page, 'pim-slow', 'last', 'R5');
  await expect(slow).toHaveAttribute('data-right', 'false');
  await expect(slow).toContainText('R6');
  await expect(slow).toContainText('11 ms');
  await expect(page.getByTestId('pim-row-R6')).toHaveAttribute('data-before', '11');

  // The RPF copy: R5 on the source tree, from R3 (the default), is dropped.
  await expect(page.getByTestId('pim-rpf-result')).toHaveCount(0);
  const rpf = await ask(page, 'pim-rpf', 'copy', 'accepted');
  await expect(rpf).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('pim-rpf-flight-packet')).toHaveAttribute('data-at', 'R5');
  await expect(page.getByTestId('pim-rpf-result')).toHaveAttribute('data-accepted', 'false');
});

test('TC-2057: after the switch only R6 still passes the RP, and moving the RP changes the shared-tree delays', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(page.getByTestId('pim-send')).toBeDisabled();
  await expect(page.getByTestId('pim-trees')).toHaveCount(0);
  await expect(await ask(page, 'pim', 'via-rp', 'all')).toHaveAttribute('data-right', 'false');
  await ask(page, 'pim-slow', 'last', 'R5');
  const r5 = page.getByTestId('pim-row-R5');
  await expect(r5).toHaveAttribute('data-before', '9');
  await expect(r5).toHaveAttribute('data-after', '5');
  await expect(r5).toHaveAttribute('data-via-rp', 'false');
  await expect(page.getByTestId('pim-row-R6')).toHaveAttribute('data-via-rp', 'true');
  await expect(page.getByTestId('pim-links')).toHaveAttribute('data-before-links', '5');
  await expect(page.getByTestId('pim-links')).toHaveAttribute('data-after-links', '6');
  await page.getByTestId('pim-rp-R6').click();
  await ask(page, 'pim-slow', 'last', 'R5');
  await expect(r5).toHaveAttribute('data-before', '13');
  await expect(page.getByTestId('pim-row-R7')).toHaveAttribute('data-before', '11');
});

test('TC-2058: the RPF check drops a copy from the wrong neighbour, and SSM needs no RP', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(await ask(page, 'pim', 'via-rp', 'r6')).toHaveAttribute('data-right', 'true');
  const result = page.getByTestId('pim-rpf-result');
  await ask(page, 'pim-rpf', 'copy', 'dropped');
  await expect(result).toHaveAttribute('data-rpf', 'R4');
  await expect(result).toHaveAttribute('data-accepted', 'false');
  await page.getByTestId('pim-rpf-from-R4').click();
  await expect(result).toHaveCount(0);
  await ask(page, 'pim-rpf', 'copy', 'accepted');
  await expect(result).toHaveAttribute('data-accepted', 'true');
  await page.getByTestId('pim-rpf-tree-shared').click();
  await ask(page, 'pim-rpf', 'copy', 'dropped');
  await expect(result).toHaveAttribute('data-rpf', 'R3');
  await expect(result).toHaveAttribute('data-accepted', 'false');
  await expect(page.getByTestId('pim-ssm')).toHaveAttribute('data-same', 'true');
  await expect(page.getByTestId('pim-ssm')).toHaveAttribute('data-links', '6');
});

test('TC-2979: after the first verdict, an RP on R4 reaches the first challenge once its packets have been sent', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await ask(page, 'pim', 'via-rp', 'r6');
  const first = page.getByTestId('challenge-rp-on-the-way');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-rp-on-the-way-hint')).toHaveCount(0);
  await page.getByTestId('challenge-rp-on-the-way-hint-button').click();
  await expect(page.getByTestId('challenge-rp-on-the-way-hint')).toBeVisible();
  await page.getByTestId('pim-rp-R6').click();
  await ask(page, 'pim-slow', 'last', 'R5');
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '13');
  await expect(first).toHaveAttribute('data-reached', 'false');
  // Choosing R4 alone does not reach it: the packets must be sent.
  await page.getByTestId('pim-rp-R4').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await ask(page, 'pim-slow', 'last', 'R6');
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '5');
  await expect(page.getByTestId('pim-row-R7')).toHaveAttribute('data-before', '6');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-rp-on-the-way-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3004: with the RPF check off, R5 and R7 take every packet twice at the switch, and restoring brings the learner’s RP back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await ask(page, 'pim', 'via-rp', 'r6');
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('pim-rp-R4').click();
  await ask(page, 'pim-slow', 'last', 'R6');
  const id = 'rulebreak-pim-rpf-check';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-nothing`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('3 回');
  await expect(page.getByTestId(`${id}-without`)).toContainText('5 回届きます。R5 と R7');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('2 つ取り除く');
  // The view the rule changes: the trees, labelled, with the copies each receiver takes.
  await expect(page.getByTestId('pim-trees')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('pim-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('pim-rule-off')).toContainText('5 回');
  await expect(page.getByTestId('pim-row-R5-copies')).toHaveAttribute('data-copies', '2');
  await expect(page.getByTestId('pim-row-R6-copies')).toHaveAttribute('data-copies', '1');
  await expect(page.getByTestId('pim-row-R7-copies')).toHaveAttribute('data-copies', '2');
  await expect(page.getByTestId('pim-rp-R3')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pim-rp-R4')).toBeDisabled();
  await expect(page.getByTestId('pim-rp-R6')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('pim-trees')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('pim-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('pim-row-R5-copies')).toHaveCount(0);
  await expect(page.getByTestId('pim-rp-R4')).toHaveAttribute('aria-selected', 'true');
  // Restored, the RP asks again before it draws.
  await expect(page.getByTestId('pim-row-R5')).toHaveCount(0);
  await ask(page, 'pim-slow', 'last', 'R6');
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '5');
});
