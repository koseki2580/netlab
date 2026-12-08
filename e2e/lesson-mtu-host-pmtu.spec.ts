import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-495..499 — the MTU lesson's Host A acts on the path MTU it learned, its
 * notes follow the packet as it plays, its links say their MTU, a data size
 * that is too big says why it was held, and each send folds the explanations
 * of earlier ones.
 */

/** The `content` the diagram draws beside a router (REQ-497), before or after its box. */
async function routerNote(page: Page, nodeId: string, pseudo: '::before' | '::after') {
  return page
    .locator(`[data-testid="netlab-canvas"] [data-id="${nodeId}"] [data-testid="topology-node"]`)
    .evaluate((element, which) => getComputedStyle(element, which).content, pseudo);
}

test.describe('English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3224: Host A refuses a DF ping bigger than its path MTU, shrinks it to fit, and forgets it on request', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    await page.getByTestId('mtu-df-toggle').check();
    const ping = page.getByTestId('demo-primary-action');
    const pathMtu = page.getByTestId('mtu-pmtud-path-mtu');

    await ping.click();
    await expect(pathMtu).toHaveText("Host A's path MTU to Host B: 604 bytes");
    const traces = await page.getByTestId('trace-hop').count();

    // The same 1200-byte DF ping again: Host A refuses it itself.
    await ping.click();
    const refusal = page.getByTestId('mtu-local-refusal');
    await expect(refusal).toContainText('message too long');
    await expect(refusal).toContainText('1228 bytes');
    await expect(refusal).toContainText('path MTU to Host B is 604');
    await expect(refusal).toContainText('Nothing was sent');
    expect(await page.getByTestId('trace-hop').count()).toBe(traces);

    await page.getByTestId('mtu-shrink-to-fit').click();
    await expect(refusal).toHaveCount(0);
    await expect(page.getByTestId('mtu-ping-bytes')).toHaveValue('576');
    const fit = page.getByTestId('challenge-fit-path-mtu');
    await expect(fit).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-fit-path-mtu-why')).toContainText(
      'Host A itself refuses any bigger DF ping',
    );

    // Forget the path MTU: a one-byte-too-big DF ping now reaches R1, which refuses it.
    await page.getByTestId('mtu-forget-path-mtu').click();
    await expect(pathMtu).toHaveText("Host A's path MTU to Host B: not learned yet");
    await page.getByTestId('mtu-ping-bytes').fill('577');
    await ping.click();
    await expect(refusal).toHaveCount(0);
    await expect(page.getByTestId('challenge-refused')).toHaveAttribute('data-reached', 'true');
    const why = page.getByTestId('challenge-refused-why');
    await expect(why).toContainText('605 bytes');
    // R1's drop is said in words in the timeline.
    await expect(page.locator('[data-testid="trace-hop"][data-event="drop"]')).toContainText(
      "bigger than the next link's MTU, and DF forbids splitting it",
    );

    // The next press — refused by Host A — folds that explanation (REQ-499).
    await page.getByTestId('mtu-ping-bytes').fill('1200');
    await ping.click();
    await expect(refusal).toBeVisible();
    await expect(why).toHaveCount(0);
    await expect(page.getByTestId('challenge-refused-why-toggle')).toHaveText('Show why it works');
  });

  test('TC-3225: the links say their MTU, and a data size above 1472 says why it was held', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    const links = page.getByTestId('mtu-link-mtus');
    await expect(links).toHaveText(
      'Links: Host A – R1 MTU 1500 · R1 – R2 (tunnel) MTU 604 · R2 – Host B MTU 1500',
    );
    expect(await routerNote(page, 'router-r1', '::before')).toContain('MTU 1500');
    expect(await routerNote(page, 'router-r1', '::after')).toContain('MTU 604 (tunnel)');
    expect(await routerNote(page, 'router-r2', '::after')).toContain('MTU 1500');

    await page.getByTestId('mtu-tunnel-slider').fill('508');
    await expect(links).toContainText('R1 – R2 (tunnel) MTU 508');
    await expect.poll(() => routerNote(page, 'router-r1', '::after')).toContain('MTU 508');

    const bytes = page.getByTestId('mtu-ping-bytes');
    await bytes.fill('2000');
    await expect(bytes).toHaveValue('1472');
    const held = page.getByTestId('mtu-ping-bytes-clamped');
    await expect(held).toContainText("Host A's own link has an MTU of 1500 bytes");
    await expect(held).toContainText('1500 − 20 IP − 8 ICMP = 1472');
    await bytes.fill('1000');
    await expect(held).toHaveCount(0);
  });

  test('TC-3228: the notes say reassembly is pending before they say it is complete', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    const notes = page.getByTestId('mtu-trace-notes');
    await page.getByTestId('demo-primary-action').click();
    await expect(notes).toContainText('Reassembly: pending (');
    await expect(notes).not.toContainText('complete');
    await expect(notes).toContainText('Reassembly: complete (3 fragments)');
    await expect(notes).toContainText('Fragments: 3');
  });
});

test.describe('Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test('TC-3226: the refusal and the link MTUs read in Japanese', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/mtu-fragmentation');
    await expect(page.getByTestId('mtu-link-mtus')).toHaveText(
      'リンク: Host A – R1 は MTU 1500 · R1 – R2 (トンネル) は MTU 604 · R2 – Host B は MTU 1500',
    );
    await page.getByTestId('mtu-df-toggle').check();
    const ping = page.getByTestId('demo-primary-action');
    await ping.click();
    await expect(page.getByTestId('mtu-pmtud-path-mtu')).toHaveText(
      'Host A が覚えた Host B への Path MTU: 604 バイト',
    );
    await ping.click();
    const refusal = page.getByTestId('mtu-local-refusal');
    await expect(refusal).toContainText('Host A はこの ping を送り出す前に断りました');
    await expect(refusal).toContainText('Path MTU は 604');
    await expect(page.getByTestId('mtu-shrink-to-fit')).toHaveText(
      '収まる大きさに縮める: データ 576 バイトで送る',
    );
  });
});
