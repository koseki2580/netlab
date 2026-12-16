import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** Predict (the first choice offered, right or wrong) and send; the verdict ends the run. */
async function sendPing(page: Page, kind: 'stack' | 'stop' = 'stack') {
  await page
    .getByTestId(kind === 'stack' ? 'mpls-guess-stack-24010' : 'mpls-guess-stop-none')
    .click();
  await page.getByTestId('mpls-send').click();
  await expect(page.getByTestId('mpls-verdict')).toBeVisible({ timeout: 15_000 });
}

test('MPLS L3VPN demo shows LDP, VPNv4, and PHP state', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/tunneling/mpls-l3vpn');

  await expect(page.getByTestId(SEL.demo.mplsLdp)).toContainText('converged');
  await expect(page.getByTestId(SEL.demo.vpnv4Route)).toContainText('10.0.2.0/24');

  await page.getByTestId(SEL.demo.mplsPhpDisable).click();
  await expect(page.getByTestId(SEL.demo.mplsPhp)).toContainText('disabled');
});

/**
 * TC-215 — each link carries the label its downstream router advertised.
 *
 * The lesson showed one stack, "3 / 24010" with PHP and "16001 / 24010"
 * without: 3 (implicit null) never appears on a wire, and 16001 is P's own
 * label, which P swaps for PE2's before the packet reaches PE2.
 */
test('the label stack on each link is the one a real LSP carries', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/tunneling/mpls-l3vpn');

  const intoP = page.getByTestId('mpls-stack-pe1-p');
  const intoPe2 = page.getByTestId(SEL.demo.mplsStack);

  await sendPing(page);
  await expect(intoP).toContainText('16001 / 24010');
  await expect(intoPe2).toContainText('24010');
  await expect(
    intoPe2,
    'implicit null is a request to pop, never a label on the wire',
  ).not.toContainText('3 /');

  await page.getByTestId(SEL.demo.mplsPhpDisable).click();
  await sendPing(page);
  await expect(intoP).toContainText('16001 / 24010');
  await expect(intoPe2, "P swaps its own label for PE2's").toContainText('16002 / 24010');
});

test('TC-1302: the engine pushes, swaps and pops, and a missing label stops the packet', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/tunneling/mpls-l3vpn');
  const status = page.getByTestId('mpls-status');
  await sendPing(page);
  await expect(status).toContainText('Delivered');
  await page.getByTestId('mpls-hex-pe1-p').click();
  await expect(page.getByTestId('mpls-hex')).toContainText('0x8847 (MPLS)');
  await expect(page.getByTestId('mpls-hex')).toContainText('24010');

  await page.getByTestId('mpls-clear-labels').selectOption('p1');
  await sendPing(page, 'stop');
  await expect(status).toContainText('Dropped at P: it has no entry for the label');
});

/** REQ-449 — the first challenge is reached by what the engine did: PE2 receives two labels. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2897: with PHP off, P swaps and PE2 receives two labels, reaching the first challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/mpls-l3vpn');
    await sendPing(page);
    const first = page.getByTestId('challenge-two-labels-at-pe2');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-two-labels-at-pe2-hint')).toHaveCount(0);
    await page.getByTestId('challenge-two-labels-at-pe2-hint-button').click();
    await expect(page.getByTestId('challenge-two-labels-at-pe2-hint')).toBeVisible();
    await page.getByTestId(SEL.demo.mplsPhpDisable).click();
    await sendPing(page);
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-two-labels-at-pe2-why')).toContainText(
      'PE2 received 16002 / 24010',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });

  test('TC-3075: clearing PE1’s label table lets the ping reach CE2 but loses the answer, reaching reply-lost', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/tunneling/mpls-l3vpn');
    const goal = page.getByTestId('challenge-reply-lost');
    await expect(goal).toHaveAttribute('data-reached', 'false');
    // Near miss: P's table cleared stops the ping on the way there.
    await page.getByTestId('mpls-clear-labels').selectOption('p1');
    await sendPing(page, 'stop');
    await expect(page.getByTestId('mpls-status')).toContainText('Dropped at P');
    await expect(goal).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('mpls-clear-labels').selectOption('pe1');
    await sendPing(page, 'stop');
    await expect(page.getByTestId('mpls-status')).toContainText('Dropped at PE1');
    await expect(goal).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-reply-lost-why')).toContainText(
      'PE1 received 24020 but had no entry for 24020',
    );
  });
});
