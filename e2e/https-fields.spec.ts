import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

const S = SEL.httpsFields;

test.use({ viewportPreset: 'wide' });

/**
 * TC-3489 — the HTTPS lesson keeps what is encrypted for the reveal, shows the
 * ClientHello's server_name, and after the answer an on-path observer view
 * hides the encrypted messages' fields (REQ-620).
 */
test('TC-3489: SNI in the ClientHello, a real signature size, the observer view after the answer', async ({
  page,
  demoPage,
}, testInfo) => {
  await demoPage.goto('/networking/https');
  const brief = page.getByTestId(S.brief);
  await expect(brief).toContainText('server_name');
  await expect(brief).not.toContainText('encrypted');
  await expect(page.getByTestId(S.observer)).toHaveCount(0);

  await page.getByTestId(S.guessHellos).click();
  await page.getByTestId(S.run).click();
  const sni = page.getByTestId(S.field('sni'));
  await expect(sni).toContainText('www.example.test');
  await expect(sni).toHaveAttribute('data-key', 'true');

  await page.getByTestId(S.showAll).click();
  await expect(page.getByTestId(S.answer)).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId(S.field('signature-algorithm'))).toContainText('Ed25519 (0x0807)');
  await expect(page.getByTestId(S.field('signature'))).toContainText('64 bytes');

  await page.getByTestId(S.observer).check();
  // The six encrypted messages are sealed; the two hellos keep their fields.
  await expect(page.getByTestId(S.sealed)).toHaveCount(6);
  await expect(page.getByTestId(S.field('signature'))).toHaveCount(0);
  await expect(sni).toContainText('www.example.test');
  await page.screenshot({ path: testInfo.outputPath('https-observer.png'), fullPage: true });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3489: the brief keeps what is encrypted for the answer', async ({
    page,
    demoPage,
  }, testInfo) => {
    await demoPage.goto('/networking/https');
    await expect(page.getByTestId(S.brief)).not.toContainText('暗号化されます');
    await page.getByTestId(S.run).click();
    await expect(page.getByTestId(S.field('sni'))).toContainText('行き先のサイト名');
    await page.getByTestId(S.showAll).click();
    await page.getByTestId(S.observer).check();
    await expect(page.getByTestId(S.sealed).first()).toContainText('読めないバイト列');
    await page.screenshot({ path: testInfo.outputPath('https-observer-ja.png'), fullPage: true });
  });
});
