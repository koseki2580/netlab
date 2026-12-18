import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * Every device the packet on the diagram has stood at since this was called.
 * It stands at each for one playback tick, shorter than a slow browser's
 * polling, so the places are recorded as the page draws them.
 */
async function recordPacketStops(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __packetStops: string[] }).__packetStops = seen;
    const note = () => {
      const at = document.querySelector('[data-testid="canvas-packet"]')?.getAttribute('data-at');
      if (at && seen[seen.length - 1] !== at) seen.push(at);
    };
    new MutationObserver(note).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-at'],
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { __packetStops: string[] }).__packetStops);
}

/**
 * REQ-520, REQ-521, REQ-522 — a lesson whose button runs a whole exchange
 * plays it on the diagram, and states what it produced only once the diagram
 * has delivered it. Each page used to list every message and the outcome while
 * the first packet was still moving.
 */

test.describe('English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3271: the DNS walk plays to the root and lists each message as it arrives', async ({
    page,
    demoPage,
  }) => {
    test.setTimeout(180_000);
    await demoPage.goto('/services/dns-resolution');
    const stops = await recordPacketStops(page);
    // The lookups wait for a prediction (REQ-598).
    await page.getByTestId('dns-guess-root').click();
    await page.getByTestId('dns-lookup-first').click();

    await expect(page.getByTestId('dns-watching')).toBeVisible();
    const listed = page.getByTestId('dns-steps').getByRole('listitem');
    expect(await listed.count()).toBeLessThan(8);
    await expect(page.getByTestId('dns-step-count')).toHaveCount(0);

    // The resolver's walk is drawn: the packet reaches Root.
    await expect.poll(stops, { timeout: 30_000 }).toContain('root');
    expect(await listed.count()).toBeLessThan(8);

    await expect(listed).toHaveCount(8, { timeout: 60_000 });
    await expect(page.getByTestId('dns-step-count')).toHaveText('The resolver asked 3 servers.');
    await expect(page.getByTestId('dns-show-all')).toHaveCount(0);
  });

  test('TC-3273: the flow-control outcome waits for the last segment', async ({
    page,
    demoPage,
  }) => {
    test.setTimeout(240_000);
    await demoPage.goto('/simulation/tcp-flow-control');
    await page.getByTestId('tcp-flow-guess-once').click();
    await page.getByTestId('tcp-flow-run').click();

    await expect(page.getByTestId('tcp-flow-watching')).toBeVisible();
    const stops = await recordPacketStops(page);
    await expect(page.getByTestId('tcp-flow-summary')).toHaveCount(0);
    await expect(page.getByTestId('challenges')).toHaveCount(0);
    await expect.poll(stops, { timeout: 30_000 }).toContain('server-1');
    const rows = page.getByTestId('tcp-flow-rows').locator('tbody tr');
    expect(await rows.count()).toBeLessThan(26);
    await expect(page.getByTestId('tcp-flow-summary')).toHaveCount(0);

    await expect(page.getByTestId('tcp-flow-delivered')).toContainText(
      '8000 of 8000 bytes arrived',
      { timeout: 150_000 },
    );
    await expect(rows).toHaveCount(26);
  });

  test('TC-3276: Run trace plays the congestion trace step by step', async ({ page, demoPage }) => {
    test.setTimeout(120_000);
    await demoPage.goto('/simulation/tcp-congestion');
    await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
    await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
    await page.getByTestId('tcp-congestion-send').click();

    const readout = page.getByTestId('tcp-congestion-readout');
    const wire = page.getByTestId('tcp-congestion-wire');
    await expect(readout).toContainText('Step 1 of 12');
    await expect(wire).toContainText('Step 1: Client sends segment 1001');
    await expect(page.getByTestId('canvas-packet')).toBeVisible();

    await expect(wire).toContainText('Step 5: Client sends segment 3001 — lost at the Router', {
      timeout: 15_000,
    });
    await expect(readout).toContainText('Step 5 of 12');
    // The lost segment stops at the Router.
    await expect(page.getByTestId('canvas-packet')).toHaveAttribute('data-at', 'router-1');
    await expect(page.getByTestId('tcp-congestion-event-9-fast-retransmit')).toHaveCount(0);

    await page.getByTestId('tcp-congestion-skip').click();
    await expect(readout).toContainText('Step 12 of 12');
    await expect(wire).toHaveCount(0);
    await expect(page.getByTestId('tcp-congestion-event-9-fast-retransmit')).toBeVisible();
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3272: すべてのメッセージを今すぐ表示 lists the whole walk at once', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/services/dns-resolution');
    // The lookups wait for a prediction (REQ-598).
    await page.getByTestId('dns-guess-root').click();
    await page.getByTestId('dns-lookup-first').click();
    await expect(page.getByTestId('dns-watching')).toContainText('図を見てください');
    await expect(page.getByTestId('dns-show-all')).toHaveText('すべてのメッセージを今すぐ表示');
    await page.getByTestId('dns-show-all').click();
    await expect(page.getByTestId('dns-steps').getByRole('listitem')).toHaveCount(8);
    await expect(page.getByTestId('dns-step-count')).toHaveText(
      'リゾルバは 3 台のサーバーに聞きました。',
    );
  });

  test('TC-3277: the flow-control and congestion lessons read in Japanese while they play', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/tcp-flow-control');
    await page.getByTestId('tcp-flow-guess-once').click();
    await page.getByTestId('tcp-flow-run').click();
    await expect(page.getByTestId('tcp-flow-show-all')).toHaveText('残りを今すぐ表示');
    await page.getByTestId('tcp-flow-show-all').click();
    await expect(page.getByTestId('tcp-flow-delivered')).toContainText(
      '8000 バイトのうち 8000 バイトが届きました',
    );

    await demoPage.goto('/simulation/tcp-congestion');
    await page.getByTestId('tcp-congestion-guess-first-fast-retransmit').click();
    await page.getByTestId('tcp-congestion-guess-tail-timeout').click();
    await page.getByTestId('tcp-congestion-send').click();
    await expect(page.getByTestId('tcp-congestion-wire')).toContainText(
      'ステップ 1：Client がセグメント 1001 を送る',
    );
    await expect(page.getByTestId('tcp-congestion-skip')).toHaveText('すべてのステップを表示');
    await page.getByTestId('tcp-congestion-skip').click();
    await expect(page.getByTestId('tcp-congestion-readout')).toContainText('12');
  });
});
