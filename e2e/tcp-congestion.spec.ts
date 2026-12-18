import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

/**
 * TC-034, and TC-174 — the lesson starts empty, so running it shows something.
 *
 * The trace is deterministic and used to be computed at mount, so the lesson's
 * one button redrew an identical chart: a learner pressed the only control on
 * the page and nothing changed, which reads as a broken lesson.
 */
test('tcp congestion demo renders deterministic phase transitions', async ({ page, demoPage }) => {
  await demoPage.goto('/simulation/tcp-congestion');

  await expect(page.getByTestId(SEL.canvas.root).first()).toBeAttached();
  await expect(
    page.getByTestId(SEL.demo.tcpCongestionEmpty),
    'the lesson waits to be run',
  ).toBeVisible();

  await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
  await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
  await page.getByTestId(SEL.demo.tcpCongestionRun).click();

  // The trace plays step by step (REQ-522); show every step at once.

  await page.getByTestId('tcp-congestion-skip').click();
  await expect(page.getByTestId(SEL.demo.tcpCongestionChart)).toBeVisible();
  // The element existing IS the assertion: step 9 produced a fast retransmit.
  await expect(page.getByTestId(SEL.demo.tcpCongestionEvent(9, 'fast-retransmit'))).toBeVisible();
  await expect(page.getByTestId(SEL.demo.tcpCongestionEvent(12, 'rto-fire'))).toBeVisible();

  await page.getByTestId(SEL.demo.tcpCongestionReset).click();
  await expect(page.getByTestId(SEL.demo.tcpCongestionEmpty)).toBeVisible();

  await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
  await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
  await page.getByTestId(SEL.demo.tcpCongestionRun).click();

  // The trace plays step by step (REQ-522); show every step at once.

  await page.getByTestId('tcp-congestion-skip').click();
  await expect(page.getByTestId(SEL.demo.tcpCongestionEvent(9, 'fast-retransmit'))).toBeVisible();

  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

/**
 * TC-3139 — after the scripted trace, the "try it" panel runs the same sender
 * with the learner's ssthresh and lost round; a low ssthresh keeps the round-3
 * window at three segments, so the loss is found by a timeout.
 */
test('TC-3139: a low ssthresh makes a round-3 loss time out, reaching the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/simulation/tcp-congestion');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
  await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
  await page.getByTestId(SEL.demo.tcpCongestionRun).click();
  // The trace plays step by step (REQ-522); show every step at once.
  await page.getByTestId('tcp-congestion-skip').click();

  const first = page.getByTestId('challenge-late-timeout');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-late-timeout-hint')).toHaveCount(0);
  await page.getByTestId('challenge-late-timeout-hint-button').click();
  await expect(page.getByTestId('challenge-late-timeout-hint')).toBeVisible();

  await page.getByTestId('tcp-try-ssthresh').selectOption('2000');
  await page.getByTestId('tcp-try-loss-round').selectOption('3');
  // The rounds wait for a prediction (REQ-716).
  await expect(page.getByTestId('tcp-try-rounds')).toHaveCount(0);
  await page.getByTestId('tcp-try-guess-timeout').click();
  await page.getByTestId('tcp-try-run').click();
  await expect(page.getByTestId('tcp-try-round-3')).toHaveAttribute('data-outcome', 'timeout');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-late-timeout-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
