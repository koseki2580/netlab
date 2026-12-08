import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/**
 * TC-3281 — the HTTP lesson shows the request it sent, and the response only
 * once that response has been delivered; it says plainly that the TCP open and
 * close are not simulated.
 */
test('TC-3281: GET /users/42 shows the request, then the response only after the server answers', async ({
  page,
  demoPage,
}, testInfo) => {
  await demoPage.goto('/networking/http');
  await expect(page.getByTestId('demo-shell-desc')).not.toContainText('one TCP connection');
  await expect(page.getByTestId('http-not-simulated')).toContainText('SYN');
  await expect(page.getByTestId('http-not-simulated')).toContainText('FIN');

  await page.getByTestId(SEL.http.getUser).click();

  const request = page.getByTestId('http-request-text');
  await expect(request).toContainText('GET /users/42 HTTP/1.1');
  await expect(request).toContainText('Host: 10.0.0.10');
  await expect(request).toContainText('Connection: close');
  await expect(page.getByTestId('http-request-status')).toContainText('delivered to the Server');

  // Nothing of the answer yet: no status line, no body, the session not successful.
  await expect(page.getByTestId('http-response-text')).toHaveCount(0);
  const exchange = page.getByTestId('http-exchange');
  await expect(exchange).not.toContainText('HTTP/1.1 200 OK');
  await expect(exchange).not.toContainText('{"user":"42"}');
  const sessionItem = page.getByTestId('http-sessions');
  await expect(sessionItem).toContainText('GET /users/42');
  await expect(sessionItem).not.toContainText('success');

  await page.getByTestId('http-answer').click();

  const response = page.getByTestId('http-response-text');
  await expect(response).toContainText('HTTP/1.1 200 OK');
  await expect(response).toContainText('Content-Type: application/json');
  await expect(response).toContainText('Connection: close');
  await expect(response).toContainText('{"user":"42"}');
  await expect(page.getByTestId('http-response-status')).toContainText('delivered to the Client');
  await expect(sessionItem).toContainText('success');
  await expect(page.getByTestId('http-close-note')).toContainText('Connection: close');
  await expect(page.getByTestId(SEL.http.getRoot)).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('http-exchange.png') });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3282: the exchange reads in Japanese and the response waits for the answer', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/http');
    await expect(page.getByTestId('http-not-simulated')).toContainText('シミュレートしていません');

    await page.getByTestId(SEL.http.getRoot).click();
    await expect(page.getByTestId('http-request-heading')).toContainText('リクエスト');
    await expect(page.getByTestId('http-request-text')).toContainText('GET / HTTP/1.1');
    await expect(page.getByTestId('http-exchange')).not.toContainText('HTTP/1.1 200 OK');

    await page.getByTestId('http-answer').click();
    await expect(page.getByTestId('http-response-heading')).toContainText('レスポンス');
    await expect(page.getByTestId('http-response-text')).toContainText('HTTP/1.1 200 OK');
    await expect(page.getByTestId('http-response-text')).toContainText('Hello, netlab');
  });
});
