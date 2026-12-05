import { expect, test } from './fixtures/harness';

/**
 * TC-981 — the multi-hop lesson runs the simulator's traceroute and lists one
 * row per probe: each router that answered "time exceeded", then the server.
 */
test.describe('English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('traceroute lists R-1, R-2, then the server', async ({ page, demoPage }) => {
    await demoPage.goto('/routing/multi-hop');
    const panel = page.getByTestId('traceroute');
    await expect(panel).toContainText('as Windows tracert does');
    await panel.getByTestId('traceroute-run').click();

    await expect(panel.getByTestId('traceroute-row-1')).toHaveText(
      'TTL 1: R-1 (10.0.0.1) — time exceeded',
    );
    await expect(panel.getByTestId('traceroute-row-2')).toHaveText(
      'TTL 2: R-2 (172.16.0.2) — time exceeded',
    );
    await expect(panel.getByTestId('traceroute-row-3')).toHaveText(
      'TTL 3: Server (203.0.113.10) — echo reply: the destination',
    );
    await expect(panel.getByRole('listitem')).toHaveCount(3);
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('the rows read in Japanese', async ({ page, demoPage }) => {
    await demoPage.goto('/routing/multi-hop');
    const panel = page.getByTestId('traceroute');
    await expect(panel).toContainText('Windows の tracert と同じく ICMP エコーで調べます');
    await panel.getByTestId('traceroute-run').click();
    await expect(panel.getByTestId('traceroute-row-1')).toHaveText(
      'TTL 1: R-1 (10.0.0.1) — 時間超過 (time exceeded)',
    );
    await expect(panel.getByTestId('traceroute-row-3')).toHaveText(
      'TTL 3: Server (203.0.113.10) — エコー応答: 宛先',
    );
  });
});

test.describe('phone', () => {
  test.use({ appLocale: 'en', viewportPreset: 'phone' });

  test('the traceroute panel fits a phone screen and still runs', async ({ page, demoPage }) => {
    await demoPage.goto('/routing/multi-hop');
    const run = page.getByTestId('traceroute-run');
    await run.scrollIntoViewIfNeeded();
    await run.tap();
    await expect(page.getByTestId('traceroute-row-3')).toContainText('Server');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2885, TC-3034: the challenges show before any send; after a TTL 1 ping, a TTL 2 ping makes R-2 answer and reaches the first', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    // TC-3034: the goals are there from the start, none reached before a send.
    await expect(page.getByTestId('challenge-second-router')).toHaveAttribute(
      'data-reached',
      'false',
    );
    await page.getByTestId('ttl-ping-send').click();
    await expect(page.getByTestId('ttl-ping-answer')).toHaveText(
      'TTL 1: R-1 (10.0.0.1) — time exceeded',
    );
    const first = page.getByTestId('challenge-second-router');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-second-router-hint')).toHaveCount(0);
    await page.getByTestId('challenge-second-router-hint-button').click();
    await expect(page.getByTestId('challenge-second-router-hint')).toBeVisible();

    await page.getByTestId('ttl-ping-up').click();
    await page.getByTestId('ttl-ping-send').click();
    await expect(page.getByTestId('ttl-ping-answer')).toHaveText(
      'TTL 2: R-2 (172.16.0.2) — time exceeded',
    );
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-second-router-why')).toContainText('172.16.0.2');
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});
