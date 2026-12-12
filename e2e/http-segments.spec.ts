import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-614, REQ-616 — HTTP messages go as TCP segments of at most one MSS, and
 * the session's address-lookup rows are said in the interface language.
 */
test.describe('in English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'wide' });

  test('TC-3475: POST /echo goes in three segments each way; GET / in one', async ({
    page,
    demoPage,
  }) => {
    test.setTimeout(120_000);
    await demoPage.goto('/networking/http');
    await page.getByTestId('http-post-echo').click();

    const request = page.getByTestId('http-request-segments');
    await expect(request).toHaveAttribute('data-count', '3', { timeout: 60_000 });
    await expect(request).toContainText('3131 bytes in 3 TCP segments');
    await expect(page.getByTestId('http-request-segments-1')).toHaveText('seq 0 · 1460 B');
    await expect(page.getByTestId('http-request-segments-2')).toHaveText('seq 1460 · 1460 B');
    await expect(page.getByTestId('http-request-segments-3')).toHaveText('seq 2920 · 211 B');

    await page.getByTestId('http-answer').click();
    const response = page.getByTestId('http-response-segments');
    await expect(response).toHaveAttribute('data-count', '3', { timeout: 60_000 });
    await expect(page.getByTestId('http-response-segments-3')).toHaveText('seq 2920 · 164 B');

    await page.getByTestId(SEL.http.getRoot).click();
    await expect(page.getByTestId('http-request-segments')).toHaveAttribute('data-count', '1', {
      timeout: 60_000,
    });
    await expect(page.getByTestId('http-request-segments-1')).toHaveText('seq 0 · 78 B');
  });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'wide' });

  test('TC-3479: the session path says its address lookup in Japanese', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/http');
    await page.getByTestId(SEL.http.getRoot).click();
    await expect(page.getByTestId(SEL.http.sessionCount)).toHaveText('1');
    const panel = page.getByTestId('http-session-detail');
    await expect(panel).toContainText('192.168.1.1 を持っているのは誰？', { timeout: 30_000 });
    await expect(panel).not.toContainText('who has');
    await expect(panel).not.toContainText(' is at ');
  });
});
