import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-440, REQ-723 — PLPMTUD: predict the search, then each probe, on a 1400-byte path with ICMP filtered (TC-2517, TC-2518, TC-3721). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** The 1400-byte path's probes, acknowledged or not (RFC 8899 search of plpmtud.ts). */
const PROBES = [
  [1452, false],
  [1326, true],
  [1389, false],
  [1357, false],
  [1341, true],
  [1349, true],
] as const;

/** Make the overall guess, then step every probe with the right answer. */
async function stepAll(page: Page, guess: string) {
  await page.getByTestId(`plpmtud-guess-${guess}`).click();
  await page.getByTestId('plpmtud-reveal-button').click();
  for (const [, acked] of PROBES) {
    await page.getByTestId(`plpmtud-step-guess-${acked ? 'acked' : 'lost'}`).click();
    await page.getByTestId('plpmtud-step-send').click();
    await expect(page.getByTestId('plpmtud-step-verdict')).toHaveAttribute('data-right', 'true');
    await page.getByTestId('plpmtud-step-next').click();
  }
}

test('TC-3721: each probe is asked before it is sent and judged only after its trip, with the reason and the next size', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/plpmtud');
  await expect(page.getByTestId('plpmtud-step')).toHaveCount(0);
  await page.getByTestId('plpmtud-guess-binary').click();
  await page.getByTestId('plpmtud-reveal-button').click();
  // The first probe: no row, no verdict, no send before a guess.
  await expect(page.getByTestId('plpmtud-step')).toHaveAttribute('data-probe', '1');
  await expect(page.getByTestId('plpmtud-step-facts')).toContainText('1452 + 48 = 1500');
  await expect(page.getByTestId('plpmtud-step-row-1')).toHaveCount(0);
  await expect(page.getByTestId('plpmtud-step-send')).toBeDisabled();
  await page.getByTestId('plpmtud-step-guess-acked').click();
  await page.getByTestId('plpmtud-step-send').click();
  if ((await page.getByTestId('plpmtud-flight-packet').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('plpmtud-step-verdict')).toHaveCount(0);
    await expect(page.getByTestId('plpmtud-step-row-1')).toHaveCount(0);
  }
  const verdict = page.getByTestId('plpmtud-step-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'false');
  await expect(verdict).toContainText('1500 > 1400');
  await expect(verdict).toContainText('1200 + ⌊252 / 2⌋ = 1326');
  await expect(page.getByTestId('plpmtud-flight-packet')).toHaveAttribute('data-at', 'tunnel');
  await expect(page.getByTestId('plpmtud-step-row-1')).toHaveAttribute('data-acked', 'false');
  await expect(page.getByTestId('plpmtud-reveal')).toHaveCount(0);
  await page.getByTestId('plpmtud-step-next').click();
  // The second probe, from the bounds the first left.
  await expect(page.getByTestId('plpmtud-step-facts')).toContainText('1326');
  await page.getByTestId('plpmtud-step-guess-acked').click();
  await page.getByTestId('plpmtud-step-send').click();
  await expect(verdict).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('plpmtud-flight-packet')).toHaveAttribute('data-at', 'client');
  await page.getByTestId('plpmtud-step-next').click();
  for (const [, acked] of PROBES.slice(2)) {
    await page.getByTestId(`plpmtud-step-guess-${acked ? 'acked' : 'lost'}`).click();
    await page.getByTestId('plpmtud-step-send').click();
    await expect(verdict).toBeVisible();
    await page.getByTestId('plpmtud-step-next').click();
  }
  await expect(page.getByTestId('plpmtud-step')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('plpmtud-step-row-6')).toHaveAttribute('data-size', '1349');
  await expect(page.getByTestId('plpmtud-reveal')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('plpmtud-result')).toHaveAttribute('data-plpmtu', '1349');
});

test('TC-2517: with ICMP filtered, 6 probe sizes settle at 1349 bytes while classic PMTUD black-holes', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/plpmtud');
  await expect(page.getByTestId('plpmtud-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('plpmtud-probes')).toHaveCount(0);
  await stepAll(page, 'ptb');
  await expect(page.getByTestId('plpmtud-reveal')).toHaveAttribute('data-right', 'false');
  const result = page.getByTestId('plpmtud-result');
  await expect(result).toHaveAttribute('data-probes', '6');
  await expect(result).toHaveAttribute('data-plpmtu', '1349');
  await expect(result).toHaveAttribute('data-datagrams', '12');
  await expect(page.getByTestId('plpmtud-probe-1')).toHaveAttribute('data-size', '1452');
  await expect(page.getByTestId('plpmtud-probe-1')).toHaveAttribute('data-acked', 'false');
  await expect(page.getByTestId('plpmtud-row-classic-blocked')).toHaveAttribute(
    'data-delivers',
    'false',
  );
  await expect(page.getByTestId('plpmtud-row-bytewise')).toHaveAttribute('data-probes', '153');
});

test('TC-2518: the hidden path MTU slider re-runs the search', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/plpmtud');
  await stepAll(page, 'binary');
  await expect(page.getByTestId('plpmtud-reveal')).toHaveAttribute('data-right', 'true');
  await page.getByTestId('plpmtud-path-mtu').fill('1500');
  await expect(page.getByTestId('plpmtud-result')).toHaveAttribute('data-probes', '1');
  await expect(page.getByTestId('plpmtud-result')).toHaveAttribute('data-plpmtu', '1452');
  await page.getByTestId('plpmtud-path-mtu').fill('1492');
  await expect(page.getByTestId('plpmtud-result')).toHaveAttribute('data-plpmtu', '1444');
});

test('TC-2635, TC-2825: after the reveal, a 1492-byte path makes the search land exactly and reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/plpmtud');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await stepAll(page, 'binary');
  const first = page.getByTestId('challenge-exact');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-exact-hint')).toHaveCount(0);
  await page.getByTestId('challenge-exact-hint-button').click();
  await expect(page.getByTestId('challenge-exact-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-widest-gap-estimate-question')).toContainText(
    'まず予想：探索の結果は、通る最大のサイズより最大で何バイト小さくなる？',
  );
  await page.getByTestId('plpmtud-path-mtu').fill('1492');
  await expect(page.getByTestId('plpmtud-result')).toHaveAttribute('data-plpmtu', '1444');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-exact-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2791, TC-2825: giving up a size after one congestion loss settles at 1318 bytes on the question’s path, labelled rule-off; restoring MAX_PROBES brings back the learner’s own path', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/plpmtud');
  await stepAll(page, 'binary');
  const result = page.getByTestId('plpmtud-result');
  await expect(result).toHaveAttribute('data-plpmtu', '1349');
  // The learner's own path, before the rule is turned off.
  await page.getByTestId('plpmtud-path-mtu').fill('1492');
  await expect(result).toHaveAttribute('data-plpmtu', '1444');
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-toggle')).toBeDisabled();
  await page.getByTestId('rulebreak-plpmtud-max-probes-guess-same').click();
  await page.getByTestId('rulebreak-plpmtud-max-probes-toggle').click();
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-result')).toHaveAttribute(
    'data-right',
    'false',
  );
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-with')).toContainText('1349 バイト');
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-without')).toContainText(
    '1318 バイト',
  );
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-protects')).toContainText(
    '1318 バイト',
  );
  await expect(result).toHaveAttribute('data-plpmtu', '1318');
  await expect(result).toHaveAttribute('data-rule', 'off');
  await expect(result).toBeInViewport();
  await expect(page.getByTestId('plpmtud-broken-note')).toContainText('規則なし');
  await expect(page.getByTestId('plpmtud-path-mtu')).toBeDisabled();
  await expect(page.getByTestId('plpmtud-row-binary')).toContainText('1349 B');
  await page.getByTestId('rulebreak-plpmtud-max-probes-toggle').click();
  await expect(page.getByTestId('rulebreak-plpmtud-max-probes-result')).toHaveCount(0);
  await expect(page.getByTestId('plpmtud-broken-note')).toHaveCount(0);
  await expect(page.getByTestId('plpmtud-path-mtu')).toBeEnabled();
  await expect(result).toHaveAttribute('data-plpmtu', '1444');
  await page.getByTestId('plpmtud-path-mtu').fill('1400');
  await expect(result).toHaveAttribute('data-plpmtu', '1349');
  await expect(result).toHaveAttribute('data-datagrams', '12');
});
