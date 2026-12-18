import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-715..720 — the congestion, email, Happy Eyeballs and trace inspector
 * lessons ask before they show what happened, and show it only once it has.
 */

/** Whether the canvas's packet marker is moving at this moment. */
const moving = (page: Page) =>
  page
    .getByTestId(SEL.canvas.packet)
    .first()
    .getAttribute('data-moving')
    .catch(() => null);

test.describe('English, desktop', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3703: the congestion trace waits for two answers and judges them once it has played', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/tcp-congestion');
    const send = page.getByTestId('tcp-congestion-send');
    await expect(send).toBeDisabled();
    await expect(page.locator('body')).not.toContainText('triggers fast retransmit');
    await page.getByTestId('tcp-congestion-guess-first-timeout').click();
    await expect(send).toBeDisabled();
    await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
    await send.click();
    // While the trace plays, no verdict.
    await expect(page.getByTestId('tcp-congestion-wire')).toBeVisible();
    await expect(page.getByTestId('tcp-congestion-verdict')).toHaveCount(0);
    await page.getByTestId('tcp-congestion-skip').click();
    const verdict = page.getByTestId('tcp-congestion-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('not even a duplicate');
    await expect(page.getByTestId('tcp-congestion-guess-first-fast-retransmit')).toHaveText(/^✓ /);
    await expect(page.getByTestId('tcp-congestion-guess-first-timeout')).toHaveText(/^✗ /);
    await expect(page.getByTestId('tcp-congestion-guess-tail-timeout')).toHaveText(/^✓ /);
  });

  test('TC-3708: the NAT64 addresses wait for two answers, and another site asks again', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/happy-eyeballs');
    await page.getByTestId('he-guess-v4-fast').click();
    await page.getByTestId('he-reveal-button').click();
    await page.getByTestId('he-site-198.51.100.7').click();
    await expect(page.getByTestId('he-synth')).toHaveCount(0);
    await expect(page.getByTestId('he-nat64-send')).toBeDisabled();
    await page.getByTestId('he-nat64-guess-aaaa-decimal').click();
    await page.getByTestId('he-nat64-guess-source-nat64').click();
    await page.getByTestId('he-nat64-send').click();
    const verdict = page.getByTestId('he-nat64-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('c6 33 64 07');
    await expect(page.getByTestId('he-synth')).toHaveText('64:ff9b::c633:6407');
    await expect(page.getByTestId('he-v4')).toHaveText('203.0.113.1 → 198.51.100.7');
    await page.getByTestId('he-site-203.0.113.200').click();
    await expect(page.getByTestId('he-synth')).toHaveCount(0);
    await expect(page.getByTestId('he-nat64-verdict')).toHaveCount(0);
  });

  test('TC-3711: the trace inspector sends nothing on open and judges the TTL and MAC once the packet stops', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/trace-inspector');
    await expect(page.getByTestId('trace-send')).toBeDisabled();
    expect(await demoPage.traces()).toHaveLength(0);
    await expect(page.getByTestId('lesson-brief')).not.toContainText('61');
    await expect(page.getByTestId('lesson-trace-timeline')).toHaveCount(0);
    await page.getByTestId('trace-guess-ttl-62').click();
    await page.getByTestId('trace-guess-mac-r3').click();
    await page.getByTestId('trace-send').click();
    if ((await moving(page)) === 'true') {
      await expect(page.getByTestId('trace-verdict')).toHaveCount(0);
      await expect(page.getByTestId('lesson-trace-timeline')).toHaveCount(0);
    }
    const verdict = page.getByTestId('trace-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false', { timeout: 30_000 });
    await expect(verdict).toContainText('got it: R-1 64, R-2 63, R-3 62, Server 61');
    await expect(verdict).toContainText('The 3 routers');
    // The bar under the record replays this packet; it offers no send that skips the prediction.
    await expect(page.getByTestId(SEL.demo.primaryAction)).toHaveCount(0);
    await expect(verdict).toContainText('came from R-3');
    await expect(page.getByTestId('trace-guess-ttl-61')).toHaveText(/^✓ /);
    await expect(page.getByTestId('lesson-trace-timeline')).toBeVisible();
  });
});

test.describe('Japanese, desktop', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3704: "Try it" hides its rounds until a prediction, and again after a change', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/tcp-congestion');
    await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
    await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
    await page.getByTestId('tcp-congestion-send').click();
    await page.getByTestId('tcp-congestion-skip').click();
    await page.getByTestId('tcp-try-ssthresh').selectOption('2000');
    await page.getByTestId('tcp-try-loss-round').selectOption('3');
    await expect(page.getByTestId('tcp-try-rounds')).toHaveCount(0);
    await expect(page.getByTestId('tcp-try-run')).toBeDisabled();
    await page.getByTestId('tcp-try-guess-timeout').click();
    await page.getByTestId('tcp-try-run').click();
    await expect(page.getByTestId('tcp-try-verdict')).toHaveAttribute('data-right', 'true');
    await expect(page.getByTestId('tcp-try-verdict')).toContainText('3 つに足りない');
    await expect(page.getByTestId('tcp-try-round-3')).toHaveAttribute('data-outcome', 'timeout');
    await page.getByTestId('tcp-try-loss-round').selectOption('4');
    await expect(page.getByTestId('tcp-try-rounds')).toHaveCount(0);
    await expect(page.getByTestId('tcp-try-verdict')).toHaveCount(0);
  });

  test('TC-3706: the email lesson says where the message went only after a guess and a send', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/email');
    await expect(page.getByTestId('mail-delivered')).toHaveCount(0);
    await expect(page.getByTestId('mail-transcript')).toHaveCount(0);
    await page.getByTestId('mail-mx-toggle-mx1').click();
    await expect(page.getByTestId('mail-mx-send')).toBeDisabled();
    await page.getByTestId('mail-mx-guess-mx1').click();
    await page.getByTestId('mail-mx-send').click();
    const verdict = page.getByTestId('mail-mx-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('mx2.example.org（優先度 20）');
    await expect(page.getByTestId('mail-delivered')).toHaveAttribute('data-attempts', '2');
    await expect(page.getByTestId('mail-transcript')).toContainText('220 mx2.example.org ESMTP');
    await page.getByTestId('mail-mx-toggle-mx1').click();
    await expect(page.getByTestId('mail-delivered')).toHaveCount(0);
    await expect(page.getByTestId('mail-mx-verdict')).toHaveCount(0);
  });
});

test.describe('Japanese, phone', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('TC-3712: on a phone the trace inspector keeps the diagram in view while the packet moves', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/trace-inspector');
    await demoPage.dismissBrief();
    await page.getByTestId('trace-guess-ttl-61').tap();
    await page.getByTestId('trace-guess-mac-r3').tap();
    await page.getByTestId('trace-send').tap();
    await expect(page.getByTestId(SEL.canvas.packet).first()).toBeVisible();
    const shown = await page.getByTestId(SEL.canvas.root).evaluate((canvas) => {
      const box = canvas.getBoundingClientRect();
      return (Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)) / box.height;
    });
    expect(shown).toBeGreaterThanOrEqual(0.99);
    const verdict = page.getByTestId('trace-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'true', { timeout: 30_000 });
    await expect(verdict).toContainText('予想どおり');
  });
});
