import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/**
 * TC-3285 — the HTTPS handshake as a Client | Server sequence the learner steps
 * through, locks on the encrypted messages, the 1-RTT round trip marked, and the
 * eavesdropper question answered only once every message is on screen.
 */
test('TC-3285: stepping through the handshake, locks, 1-RTT and the eavesdropper answer', async ({
  page,
  demoPage,
}, testInfo) => {
  await demoPage.goto('/networking/https');
  await expect(page.getByTestId('https-seq-col-client')).toHaveText('Client');
  await expect(page.getByTestId('https-seq-col-server')).toHaveText('Server');
  await expect(page.getByTestId('https-seq-empty')).toBeVisible();
  await expect(page.getByTestId('https-lock-legend')).toContainText('Encrypted');

  await page.getByTestId('https-guess-hellos').click();
  await page.getByTestId(SEL.demo.tlsRunHandshake).click();

  const arrows = page.getByTestId('https-arrow');
  await expect(arrows).toHaveCount(1);
  await expect(arrows.first()).toContainText('ClientHello');
  await expect(arrows.first()).toHaveAttribute('data-from', 'client');
  await expect(page.getByTestId('https-eavesdrop-answer')).toHaveCount(0);

  await page.getByTestId('https-next').click();
  await page.getByTestId('https-next').click();
  await expect(arrows).toHaveCount(3);
  await expect(arrows.nth(2)).toContainText('EncryptedExtensions');
  await expect(arrows.nth(2)).toContainText('http/1.1');
  await expect(page.getByTestId('https-eavesdrop-answer')).toHaveCount(0);

  await page.getByTestId('https-show-all').click();
  await expect(arrows).toHaveCount(8);
  await expect(page.getByTestId('https-lock')).toHaveCount(7); // six arrows + the legend
  await expect(arrows.nth(0).getByTestId('https-lock')).toHaveCount(0);
  await expect(arrows.nth(1).getByTestId('https-lock')).toHaveCount(0);
  await expect(arrows.nth(2).getByTestId('https-lock')).toBeVisible();
  await expect(page.getByTestId('https-rtt')).toContainText('1 round trip');
  await expect(page.getByTestId('https-rtt').getByTestId('https-arrow')).toHaveCount(6);
  const answer = page.getByTestId('https-eavesdrop-answer');
  await expect(answer).toHaveAttribute('data-right', 'true');
  await expect(answer).toContainText('Only ClientHello and ServerHello');

  const raw = page.getByTestId('https-raw');
  await expect(raw.getByTestId(SEL.demo.traceLog)).toBeHidden();
  await expect(raw.getByTestId('https-raw-summary')).toHaveText('Raw handshake fields');
  await raw.getByTestId('https-raw-summary').click();
  await expect(raw.getByTestId(SEL.demo.traceLog)).toBeVisible();
  await expect(raw.getByTestId(SEL.demo.traceLog)).toContainText('tls:client-hello');

  await page.screenshot({ path: testInfo.outputPath('https-sequence.png'), fullPage: true });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3286: the ALPN mismatch is ClientHello and an unlocked alert, named in Japanese', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/https');
    await page.getByTestId(SEL.demo.tlsForceAlpnMismatch).click();
    await page.getByTestId('https-show-all').click();

    const arrows = page.getByTestId('https-arrow');
    await expect(arrows).toHaveCount(2);
    await expect(arrows.nth(0)).toContainText('ClientHello');
    await expect(arrows.nth(1)).toContainText('警告');
    await expect(arrows.nth(1)).toHaveAttribute('data-encrypted', 'false');
    await expect(arrows.nth(1)).toHaveAttribute('data-from', 'server');
    await expect(page.getByTestId('https-eavesdrop-answer')).toContainText('すべて読めます');
  });
});
