import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-485 / REQ-486 — the visual routing drill says why the longest match wins.
 *
 * A wrong pick used to get one line naming the winner; nothing showed which
 * rows contained the destination, or why the most specific-looking /24 did
 * not. Every link also carried an unexplained ⚠ (the editor's "missing IP
 * configuration"), and the device names were a few pixels high.
 */
const TID = {
  row: 'visual-routing-drill-row',
  answer: 'visual-routing-drill-answer-',
  advance: 'visual-routing-drill-advance',
  feedback: 'visual-routing-drill-feedback',
  canvas: 'visual-routing-drill-canvas',
  node: 'topology-node',
};

test.use({ viewportPreset: 'desktop' });

/** Answer questions (with the first button) until one has a row that misses the destination. */
async function answerUntilARowMisses(page: Page): Promise<void> {
  for (let question = 0; question < 8; question += 1) {
    await page.locator(`[data-testid^="${TID.answer}"]`).first().click();
    const missed = page.locator(`[data-testid="${TID.row}"][data-route-match="no-match"]`);
    await expect(page.locator(`[data-testid="${TID.row}"][data-route-match]`)).toHaveCount(4);
    if ((await missed.count()) > 0) return;
    await page.getByTestId(TID.advance).click();
  }
  throw new Error('no question in the session had a row that misses the destination');
}

test('TC-3203: an answer grades every row and marks the longest match; the diagram is legible and unmarked', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/learning/visual-routing');
  const rows = page.getByTestId(TID.row);
  await expect(rows).toHaveCount(4);
  // Before the answer no row is graded.
  await expect(page.locator(`[data-testid="${TID.row}"][data-route-match]`)).toHaveCount(0);

  // REQ-486: no warning marker on any link, and names at least 10 px high.
  const canvas = page.getByTestId(TID.canvas);
  await expect(canvas.getByTestId(TID.node)).toHaveCount(5);
  await expect(canvas.locator('.netlab-validation-tooltip')).toHaveCount(0);
  const heights = await canvas
    .getByTestId(TID.node)
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.lastElementChild as HTMLElement).getBoundingClientRect().height),
    );
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(10);

  await answerUntilARowMisses(page);
  const winner = page.locator(`[data-testid="${TID.row}"][data-route-winner="true"]`);
  await expect(winner).toHaveCount(1);
  await expect(winner).toContainText('✓');
  await expect(winner).toContainText('longest match');
  const missed = page.locator(`[data-testid="${TID.row}"][data-route-match="no-match"]`).first();
  await expect(missed).toContainText(/✗ (1st|2nd|3rd|4th) octet \d+ ≠ \d+/);
  await expect(page.getByTestId(TID.feedback)).toContainText(/Which routes contain [\d.]+\?/);
  await expect(page.getByTestId(TID.feedback)).toContainText(/Longest matching prefix: \/\d+ — /);
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3208: the drill grades rows and explains the longest match in Japanese', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/learning/visual-routing');
    await answerUntilARowMisses(page);
    const missed = page.locator(`[data-testid="${TID.row}"][data-route-match="no-match"]`).first();
    await expect(missed).toContainText(/第 \d オクテット \d+ ≠ \d+/);
    await expect(page.getByTestId(TID.feedback)).toContainText('一致した中で最長のプレフィックス');
  });
});
