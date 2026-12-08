import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('HTTP/3 demo keeps unaffected QUIC streams moving', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/http3');

  // The frame order lives inside the demo's trace region; it fills on Run.
  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await page.getByTestId(SEL.demo.h3StreamLossToggle).click();
  await page.getByTestId('h3-run').click();
  await expect(traceLog).toContainText('SETTINGS on the control stream');
  await expect(page.getByTestId(SEL.demo.h3Stream(4))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h3Stream(0))).toContainText('complete');
  await expect(page.getByTestId(SEL.demo.h3Stream(8))).toContainText('complete');
});

test('TC-2955: estimating, then losing a packet of stream 8 stalls only /c and reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http3');

  const first = page.getByTestId('challenge-stall-c');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-stall-c-hint')).toHaveCount(0);
  await page.getByTestId('challenge-stall-c-hint-button').click();
  await expect(page.getByTestId('challenge-stall-c-hint')).toBeVisible();

  await page.getByTestId('challenge-stall-c-estimate-input').fill('8');
  await page.getByTestId('challenge-stall-c-estimate-set').click();
  await page.getByTestId('h3-lose-stream-8').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('h3-run').click();
  await expect(page.getByTestId(SEL.demo.h3Stream(8))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h3Stream(4))).toContainText('complete');

  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-stall-c-why')).toBeVisible();
  await expect(page.getByTestId('challenge-stall-c-estimate-result')).toBeVisible();
  // count-complete is reached by the same loss but waits for its own estimate.
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3025: with per-stream ordering off, a loss on stream 4 stalls 4, 8 and 12; restoring brings back the learner’s chosen stream', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http3');
  // The learner's own choice, which must come back after the rule is restored.
  await page.getByTestId('h3-lose-stream-12').click();
  await page.getByTestId('h3-run').click();
  const id = 'rulebreak-http3-per-stream-order';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-only-lost`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('3 of 4 streams (0, 8 and 12)');
  await expect(page.getByTestId(`${id}-without`)).toContainText(
    'streams 4, 8 and 12 wait and only 1 of 4 (0)',
  );
  await expect(page.getByTestId(`${id}-protects`)).toContainText('saves 2 of 4 requests');
  await expect(page.getByTestId('h3-rule-off')).toContainText('Rule off');
  const stream = (n: number) => page.getByTestId(SEL.demo.h3Stream(n));
  await expect(stream(0)).toHaveAttribute('data-status', 'complete');
  await expect(stream(4)).toHaveAttribute('data-status', 'stalled');
  await expect(stream(8)).toHaveAttribute('data-status', 'stalled');
  await expect(stream(12)).toHaveAttribute('data-status', 'stalled');
  await expect(page.getByTestId('h3-lose-stream-0')).toBeDisabled();
  await expect(page.getByTestId(SEL.demo.h3StreamLossToggle)).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('h3-streams')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('h3-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('h3-lose-stream-12')).toHaveAttribute('aria-pressed', 'true');
  await expect(stream(12)).toHaveAttribute('data-status', 'stalled');
  await expect(stream(4)).toHaveAttribute('data-status', 'complete');
  await expect(stream(8)).toHaveAttribute('data-status', 'complete');
});
