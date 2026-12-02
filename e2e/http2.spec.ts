import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('HTTP/2 demo shows multiplexing and TCP transport HOL', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/http2');

  await expect(page.getByTestId(SEL.demo.h2DataFrame).first()).toContainText('stream=1');

  await page.getByTestId(SEL.demo.h2TcpLossToggle).click();
  await expect(page.getByTestId(SEL.demo.h2Stream(1))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h2Stream(3))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h2Stream(5))).toContainText('stalled');
  await expect(page.getByTestId(SEL.demo.h2Stream(7))).toContainText('stalled');
});

test('TC-2957: estimating, then losing a TCP segment reaches the stall-count challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http2');

  const first = page.getByTestId('challenge-count-stalled');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-count-stalled-hint')).toHaveCount(0);
  await page.getByTestId('challenge-count-stalled-hint-button').click();
  await expect(page.getByTestId('challenge-count-stalled-hint')).toBeVisible();

  await page.getByTestId('challenge-count-stalled-estimate-input').fill('1');
  await page.getByTestId('challenge-count-stalled-estimate-set').click();
  await page.getByTestId(SEL.demo.h2TcpLossToggle).click();

  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-count-stalled-why')).toBeVisible();
  await expect(page.getByTestId('challenge-count-stalled-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
