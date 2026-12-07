import { expect, test } from './fixtures/harness';

/**
 * REQ-480 — a send from outside says who sent it and what became of it.
 *
 * A learner sent out from Client A (row 192.168.1.10:54321 ↔ 203.0.113.1:1024,
 * other side 198.51.100.10:80), then sent in to 203.0.113.1:1024. It was
 * dropped, but the only reason was "no-nat-entry" far down the page, the green
 * status still told of the send out, and the sender's port — 55000, not 80,
 * the whole reason — was shown nowhere.
 */
test.describe('in English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3194: a send to A’s reply port from a new port is dropped with the reason; from port 80 it gets in', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId('nat-send-client-a').click();
    await expect(page.getByTestId('nat-inside-global')).toHaveText('203.0.113.1:1024');
    await expect(page.getByTestId('nat-result')).toBeVisible();

    await page.getByTestId('nat-inbound-port').selectOption('1024');
    const send = page.getByTestId('nat-send-inbound');
    await expect(send).toHaveText('▶ Send in from 198.51.100.10:55000 to 203.0.113.1:1024');
    await send.click();

    const result = page.getByTestId('nat-inbound-result');
    await expect(result).toHaveAttribute('data-result', 'dropped');
    await expect(result).toContainText('No row for 198.51.100.10:55000 → 203.0.113.1:1024');
    await expect(result).toContainText('only lets in replies from 198.51.100.10:80');
    await expect(result).toContainText('Dropped at R-Edge');
    // The status is the last send's: the line about the send out is gone.
    await expect(page.getByTestId('nat-result')).toHaveCount(0);
    // The trace is named by where it was addressed, not by a machine it never reached.
    await expect(page.getByTestId('trace-selector-chip').last()).toContainText(
      'TCP SYN to 203.0.113.1:1024',
    );
    await page.screenshot({ path: test.info().outputPath('dropped.png') });

    await page.getByTestId('nat-inbound-sender-port').selectOption('80');
    await expect(send).toHaveText('▶ Send in from 198.51.100.10:80 to 203.0.113.1:1024');
    await send.click();
    await expect(result).toHaveAttribute('data-result', 'reply');
    await expect(result).toContainText('192.168.1.10:54321');
    await expect(result).toContainText('Client A');
    await page.screenshot({ path: test.info().outputPath('reply.png') });

    // A send out puts the sharing line back and clears the inbound one.
    await page.getByTestId('nat-send-client-b').click();
    await expect(page.getByTestId('nat-result')).toBeVisible();
    await expect(result).toHaveCount(0);
  });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3195: the same drop is explained in Japanese, naming the sender', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId('nat-send-client-a').click();
    await expect(page.getByTestId('nat-inside-global')).toHaveText('203.0.113.1:1024');
    await page.getByTestId('nat-inbound-port').selectOption('1024');
    const send = page.getByTestId('nat-send-inbound');
    await expect(send).toHaveText('▶ 外の 198.51.100.10:55000 から 203.0.113.1:1024 へ送る');
    await send.click();
    const result = page.getByTestId('nat-inbound-result');
    await expect(result).toContainText(
      '198.51.100.10:55000 → 203.0.113.1:1024 に合う行はありません',
    );
    await expect(result).toContainText('198.51.100.10:80 からの返事だけ');
    await page.screenshot({ path: test.info().outputPath('dropped-ja.png') });
  });
});
