import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('HTTP/3 demo keeps unaffected QUIC streams moving', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/http3');

  // h3 frame log lives inside the demo's trace region.
  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await expect(traceLog).toContainText('h3:frame(SETTINGS)');

  await page.getByTestId(SEL.demo.h3StreamLossToggle).click();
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
  await expect(page.getByTestId(SEL.demo.h3Stream(8))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h3Stream(4))).toContainText('complete');

  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-stall-c-why')).toBeVisible();
  await expect(page.getByTestId('challenge-stall-c-estimate-result')).toBeVisible();
  // count-complete is reached by the same loss but waits for its own estimate.
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
