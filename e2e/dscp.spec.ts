import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

/** The verdict waits for the packet to cross the diagram. */
const DONE = { timeout: 20_000 };

async function sendMarked(page: Page, dscp: number, queue: 'ef' | 'be') {
  await page.getByTestId(`dscp-mark-${dscp}`).click();
  await page.getByTestId(`dscp-guess-queue-${queue}`).click();
  await page.getByTestId(SEL.demo.dscpSend).click();
}

test('TC-3583: 34 predicted to take ef: nothing shows while the packet moves, then be and 0x88', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dscp');
  await expect(page.getByTestId(SEL.demo.dscpSend)).toBeDisabled();
  await sendMarked(page, 34, 'ef');
  const log = page.getByTestId(SEL.demo.traceLog).first();
  const verdict = page.getByTestId('dscp-verdict');
  await expect(page.getByTestId(SEL.demo.dscpSend)).toHaveText('Sending…');
  await expect(log).toContainText('No packet sorted yet');
  await expect(verdict).toHaveCount(0);

  await expect(verdict).toHaveAttribute('data-right', 'false', DONE);
  await expect(verdict).toContainText('Not what you predicted');
  await expect(verdict).toContainText('R1 put it in be');
  await expect(verdict).toContainText('0x88');
  await expect(log).toContainText('DSCP 34 (AF41) went into queue be');
  await expect(log).not.toContainText('shaper:');

  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('TC-2989: one packet marked 34 lands in best effort (not EF), then one marked 46 reaches the EF queue', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dscp');
  const first = page.getByTestId('challenge-ef-queue');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-ef-queue-hint')).toHaveCount(0);
  await page.getByTestId('challenge-ef-queue-hint-button').click();
  await expect(page.getByTestId('challenge-ef-queue-hint')).toBeVisible();
  await sendMarked(page, 34, 'be');
  await expect(page.getByTestId('challenge-marked-but-be')).toHaveAttribute(
    'data-reached',
    'true',
    DONE,
  );
  await expect(first).toHaveAttribute('data-reached', 'false');
  await sendMarked(page, 46, 'ef');
  await expect(first).toHaveAttribute('data-reached', 'true', DONE);
  await expect(page.getByTestId('challenge-ef-queue-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
