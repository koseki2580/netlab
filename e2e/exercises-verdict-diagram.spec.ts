import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3496 — after a Check that misses, the verdict is shown on the network
 * (REQ-623): on a phone the diagram and the verdict's first line are in view
 * together, the failing packet replays by itself, and a host that took the
 * gateway's address shows the ARP question for it answered by two MACs, as the
 * simulator ran it (TC-3528).
 */
const X = SEL.exercises;
const ID = 'l1-host-address~0';

test.use({ viewportPreset: 'phone', appLocale: 'ja' });

async function open(page: Page) {
  await page.goto(`/#/exercises/do/${ID}`);
  await expect(page.getByTestId(X.panel)).toHaveAttribute('data-exercise-id', ID);
  await expect(page.getByTestId(X.diagram).getByTestId(SEL.canvas.node).last()).toBeVisible();
}

/** The address chip offered for the PC, by its text. */
const chip = (page: Page, address: string) =>
  page.getByTestId(X.settings).locator('[data-testid^="exercise-chip-"]', {
    hasText: new RegExp(`^${address.replace(/\./g, '\\.')}$`),
  });

test('TC-3496: the gateway address taken by a PC shows the ARP answered twice', async ({
  page,
}) => {
  await open(page);
  await chip(page, '192.168.1.1').click();
  await page.getByTestId(X.check).tap();
  await expect(page.getByTestId(X.result)).toHaveAttribute('data-passed', 'false');

  await expect(page.getByTestId(X.diagram)).toBeInViewport({ ratio: 0.6 });
  await expect(page.getByTestId(X.resultSummary)).toBeInViewport({ ratio: 1 });

  const card = page.getByTestId(X.arpDuplicate);
  await expect(card.getByTestId(X.arpAsk)).toContainText('「192.168.1.1 はだれ？」');
  const answers = card.getByTestId(X.arpAnswer);
  await expect(answers).toHaveCount(2);
  const macs = await answers.evaluateAll((items) =>
    items.map((item) => item.getAttribute('data-mac')),
  );
  expect(new Set(macs).size).toBe(2);
  for (const mac of macs) expect(mac).toMatch(/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/);
  await expect(answers.nth(0)).toContainText(macs[0]!);
  await expect(card.getByTestId(X.arpReal)).toContainText('本物のネットワークでは');
  // REQ-638: the simulator ran the exchange, and its last answer is the one kept.
  await expect(card.getByTestId(X.arpReal)).toContainText('あとから来たほうを信じます。ここでは');
  await expect(card.getByTestId(X.arpReal)).not.toContainText('シミュレータ');
  await page.screenshot({ path: test.info().outputPath('verdict-diagram.png') });
});

test('TC-3496: an address off the network replays its packet without a press', async ({ page }) => {
  await open(page);
  await chip(page, '192.168.2.108').click();
  await page.getByTestId(X.check).tap();
  await expect(page.getByTestId(X.result)).toHaveAttribute('data-passed', 'false');
  await expect(page.getByTestId(X.diagram).getByTestId(SEL.canvas.packet)).toBeVisible();
  await expect(page.getByTestId(X.diagram)).toBeInViewport({ ratio: 0.6 });
  await expect(page.getByTestId(X.resultSummary)).toBeInViewport({ ratio: 1 });
});
