import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-413, REQ-727 — Wi-Fi roaming: predict the call, play the roams, move the threshold, predict CAPWAP paths (TC-2178, TC-2179, TC-3730). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Guess, send, and wait for the verdict of one predict-and-send card. */
async function ask(page: Page, prefix: string, question: string, option: string) {
  await page.getByTestId(`${prefix}-guess-${question}-${option}`).click();
  await page.getByTestId(`${prefix}-send`).click();
  const verdict = page.getByTestId(`${prefix}-verdict`);
  await expect(verdict).toBeVisible();
  return verdict;
}

test('TC-3730: the roams play against the 150 ms budget before the verdict; the CAPWAP path asks for its cable links first', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wifi-roaming');
  await expect(page.getByTestId('roam-times')).toHaveCount(0);
  await page.getByTestId('roam-guess-call-both').click();
  await page.getByTestId('roam-send').click();
  if ((await page.getByTestId('roam-clock').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('roam-verdict')).toHaveCount(0);
    await expect(page.getByTestId('roam-total-full-8021x')).toHaveCount(0);
  }
  await expect(page.getByTestId('roam-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('roam-verdict')).toContainText('260 ms');
  await expect(page.getByTestId('roam-step-full-8021x-eap')).toContainText('240 ms');

  await expect(page.getByTestId('roam-path')).toHaveCount(0);
  await page.getByTestId('roam-dst-AP2').click();
  const central = await ask(page, 'roam-path', 'links', '2');
  await expect(central).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('roam-path')).toHaveAttribute('data-links', '6');
  await page.getByTestId('roam-mode-local').click();
  await expect(page.getByTestId('roam-path')).toHaveCount(0);
  const local = await ask(page, 'roam-path', 'links', '2');
  await expect(local).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('roam-path')).toHaveAttribute('data-via-wlc', 'false');
});

test('TC-2178: full 802.1X takes 260 ms and breaks the call, 802.11r takes 10 ms, and a nearer RADIUS server or a sticky threshold changes the result', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wifi-roaming');
  await expect(page.getByTestId('roam-send')).toBeDisabled();
  await expect(page.getByTestId('roam-times')).toHaveCount(0);
  await expect(await ask(page, 'roam', 'call', 'both')).toHaveAttribute('data-right', 'false');
  const full = page.getByTestId('roam-total-full-8021x');
  await expect(full).toHaveAttribute('data-ms', '260');
  await expect(full).toHaveAttribute('data-survives', 'false');
  await expect(page.getByTestId('roam-total-ft')).toHaveAttribute('data-ms', '10');
  await expect(page.getByTestId('roam-total-ft')).toHaveAttribute('data-survives', 'true');
  // A nearer RADIUS server clears the verdict and is asked again.
  await page.getByTestId('roam-radius').fill('10');
  await expect(page.getByTestId('roam-verdict')).toHaveCount(0);
  await expect(await ask(page, 'roam', 'call', 'both')).toHaveAttribute('data-right', 'true');
  await expect(full).toHaveAttribute('data-ms', '100');
  await expect(full).toHaveAttribute('data-survives', 'true');
  await expect(page.getByTestId('roam-points')).toHaveAttribute('data-points', '33,68');
  await page.getByTestId('roam-threshold').fill('-85');
  await expect(page.getByTestId('roam-points')).toHaveAttribute('data-points', '42,77');
});

test('TC-2179: central switching sends a packet through the WLC; local switching keeps it on the shortest wired path', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wifi-roaming');
  await expect(await ask(page, 'roam', 'call', 'only-ft')).toHaveAttribute('data-right', 'true');
  await ask(page, 'roam-path', 'links', '6');
  const path = page.getByTestId('roam-path');
  await expect(path).toHaveAttribute(
    'data-hops',
    'Phone A > AP1 > SW1 > Core > WLC > Core > SW2 > AP3 > Phone B',
  );
  await expect(path).toHaveAttribute('data-via-wlc', 'true');
  await page.getByTestId('roam-mode-local').click();
  await page.getByTestId('roam-dst-AP2').click();
  await ask(page, 'roam-path', 'links', '2');
  await expect(path).toHaveAttribute('data-hops', 'Phone A > AP1 > SW1 > AP2 > Phone B');
  await expect(path).toHaveAttribute('data-links', '2');
  await expect(path).toHaveAttribute('data-via-wlc', 'false');
});

test('TC-2983: after the reveal, an estimate first, then a 15 ms RADIUS round trip reaches the longest one that keeps the call and 20 ms does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wifi-roaming');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await ask(page, 'roam', 'call', 'only-ft');
  const first = page.getByTestId('challenge-radius-budget');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-radius-budget-hint')).toHaveCount(0);
  await page.getByTestId('challenge-radius-budget-hint-button').click();
  await expect(page.getByTestId('challenge-radius-budget-hint')).toBeVisible();
  await page.getByTestId('challenge-radius-budget-estimate-input').fill('20');
  await page.getByTestId('challenge-radius-budget-estimate-set').click();
  const full = page.getByTestId('roam-total-full-8021x');
  await page.getByTestId('roam-radius').fill('20');
  await ask(page, 'roam', 'call', 'only-ft');
  await expect(full).toHaveAttribute('data-ms', '180');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('roam-radius').fill('15');
  await ask(page, 'roam', 'call', 'both');
  await expect(full).toHaveAttribute('data-ms', '140');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-radius-budget-why')).toBeVisible();
  await expect(page.getByTestId('challenge-radius-budget-estimate-result')).toHaveAttribute(
    'data-close',
    'false',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3013: with the roam margin off, the fading corridor walk roams 14 times, the threshold is locked, and restoring the margin returns the learner’s threshold', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wifi-roaming');
  await ask(page, 'roam', 'call', 'only-ft');
  // The learner's own threshold before the rule is broken.
  await page.getByTestId('roam-threshold').fill('-85');
  const points = page.getByTestId('roam-points');
  await expect(points).toHaveAttribute('data-points', '42,77');
  const id = 'rulebreak-wifi-roaming-margin';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-better`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-without`)).toContainText('14 回ローミング');
  const corridor = page.getByTestId('roam-corridor');
  await expect(corridor).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('roam-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('roam-rule-off')).toContainText('±3 dB');
  await expect
    .poll(async () => ((await points.getAttribute('data-points')) ?? '').split(',').length)
    .toBe(14);
  await expect(page.getByTestId('roam-threshold')).toBeDisabled();
  await expect(page.getByTestId('roam-threshold')).toHaveValue('-70');
  await page.getByTestId(`${id}-show`).click();
  await expect(corridor).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('roam-rule-off')).toHaveCount(0);
  await expect(corridor).toHaveAttribute('data-broken', 'false');
  await expect(page.getByTestId('roam-threshold')).toBeEnabled();
  await expect(page.getByTestId('roam-threshold')).toHaveValue('-85');
  await expect(points).toHaveAttribute('data-points', '42,77');
});
