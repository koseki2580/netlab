import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** REQ-530..532 — the HTTP/3 lesson runs on demand, names the chosen loss and compares HTTP/2 over TCP. */
test('TC-3294: nothing is shown complete before Run; losing stream 8 marks its lost DATA and resend, and HTTP/2 holds back /c and /d', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/http3');
  const stream = (n: number) => page.getByTestId(SEL.demo.h3Stream(n));
  for (const n of [0, 4, 8, 12]) {
    await expect(stream(n)).toHaveAttribute('data-status', 'not-sent');
    await expect(stream(n)).toContainText('not sent yet');
  }
  await expect(page.getByTestId('h3-frames-empty')).toBeVisible();
  await expect(page.getByTestId('h3-brief-loss')).toContainText('No packet is lost yet');

  await page.getByTestId('h3-lose-stream-8').click();
  await expect(page.getByTestId('h3-brief-loss')).toContainText('The loss hits stream 8 (/c)');
  await expect(page.getByTestId('h3-brief-loss')).not.toContainText('complete');
  await expect(page.getByTestId('rulebreak-http3-per-stream-order-toggle')).toHaveCount(0);
  await expect(stream(8)).toHaveAttribute('data-status', 'not-sent');
  await page.getByTestId('h3-run').click();

  await expect(stream(8)).toContainText('stalled — waits for the resend');
  await expect(page.getByTestId('h3-brief-loss')).toContainText(
    'The loss here hits stream 8 (/c); it waits for the lost data to be sent again, while 0, 4 and 12 complete',
  );
  await expect(stream(4)).toHaveAttribute('data-status', 'complete');
  await expect(page.getByTestId('h2-request-a')).toHaveAttribute('data-status', 'complete');
  await expect(page.getByTestId('h2-request-b')).toHaveAttribute('data-status', 'complete');
  await expect(page.getByTestId('h2-request-c')).toHaveAttribute('data-status', 'stalled');
  await expect(page.getByTestId('h2-request-d')).toHaveAttribute('data-status', 'stalled');
  await expect(page.getByTestId('h3-compare-summary')).toContainText(
    'HTTP/3: 1 of 4 waits. HTTP/2 over TCP: 2 of 4 wait',
  );

  const lost = page.getByTestId('h3-frame-6');
  await expect(lost).toHaveAttribute('data-kind', 'lost');
  await expect(lost).toHaveText('LOST: Stream 8 (/c): response DATA — packet lost');
  const resent = page.getByTestId('h3-frame-9');
  await expect(resent).toHaveAttribute('data-kind', 'resent');
  await expect(resent).toContainText('Stream 8 (/c): response DATA sent again in a new packet');
  await expect(page.getByTestId(SEL.demo.traceLog).first()).not.toContainText('h3:frame(');

  // Choosing another stream puts the requests back to "not sent yet".
  await page.getByTestId('h3-lose-stream-0').click();
  await expect(stream(0)).toHaveAttribute('data-status', 'not-sent');
  await page.getByTestId('h3-run').click();
  await expect(page.getByTestId('h3-compare-summary')).toContainText(
    'HTTP/2 over TCP: 4 of 4 wait',
  );
  await page.screenshot({ path: test.info().outputPath('http3-comparison.png'), fullPage: true });
});
