import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

async function lose(page: Page, segment: number, guess: readonly number[]) {
  await page.getByTestId(`h2-segment-${segment}`).click();
  for (const stream of guess) await page.getByTestId(`h2-guess-${stream}`).click();
  await page.getByTestId('h2-run').click();
}

test('TC-3564: losing segment 7 makes streams 5 and 7 wait, and everything completes after the resend', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http2');
  const run = page.getByTestId('h2-run');
  const stream = (id: number) => page.getByTestId(SEL.demo.h2Stream(id));
  await expect(run).toBeDisabled();
  await page.getByTestId('h2-segment-7').click();
  await expect(run).toBeDisabled();
  await expect(page.getByTestId('lesson-brief')).not.toContainText('every stream');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  for (const id of [1, 3, 5, 7]) {
    await expect(stream(id)).toHaveAttribute('data-state', 'not-sent');
    await page.getByTestId(`h2-guess-${id}`).click();
  }
  await run.click();
  await expect(page.getByTestId('h2-verdict')).toHaveCount(0);
  // Stream 7's last segment is behind the gap: it arrived, and TCP holds it.
  await expect(page.getByTestId('h2-segment-8')).toHaveAttribute('data-state', 'held', {
    timeout: 15_000,
  });
  await expect(stream(1)).toHaveAttribute('data-state', 'complete');
  await expect(stream(7)).toHaveAttribute('data-state', 'waiting');

  const verdict = page.getByTestId('h2-verdict');
  await expect(verdict).toHaveAttribute('data-right', 'false', { timeout: 15_000 });
  await expect(verdict).toContainText('2 of 4 streams waited (5, 7)');
  for (const id of [1, 3, 5, 7]) {
    await expect(stream(id)).toHaveAttribute('data-state', 'complete');
    await expect(stream(id)).toHaveAttribute('data-waited', String(id >= 5));
  }
  await expect(page.getByTestId('h2-wire')).toContainText('resend of segment 7');
});

test('TC-2957: the one-stream challenge is reached by losing segment 8, once it has played', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http2');
  await lose(page, 1, [1]);
  await page.getByTestId('h2-skip').click();
  const first = page.getByTestId('challenge-one-waits');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-one-waits-hint')).toHaveCount(0);
  await page.getByTestId('challenge-one-waits-hint-button').click();
  await expect(page.getByTestId('challenge-one-waits-hint')).toBeVisible();

  await page.getByTestId('h2-again').click();
  await lose(page, 8, [7]);
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('h2-verdict')).toHaveAttribute('data-right', 'true', {
    timeout: 15_000,
  });
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-one-waits-why')).toBeVisible();
});
