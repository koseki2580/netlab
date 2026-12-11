import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3412, TC-3415..TC-3417, TC-3421..TC-3423 — the learner sees the packet
 * travel before the lesson says how the send ended (REQ-591); TTL is visible
 * per hop with the Hop Inspector beside it (REQ-592, REQ-593); the NAT reply
 * is said as its destination restored (REQ-590); the ARP lesson's second
 * send is predicted first (REQ-595) and its step card waits for a step
 * (REQ-594). A learner review found the verdict, ✓ Reached and the
 * explanation on screen while the packet was still at the first router.
 */
const S = SEL.packetFirst;

/** Screenshots for a reviewer, only when asked for (`LESSON_SHOTS=<dir>`). */
async function shot(page: Page, name: string) {
  const dir = process.env.LESSON_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

async function packetRests(page: Page) {
  await expect(page.getByTestId(S.packet)).toHaveAttribute('data-moving', 'false', {
    timeout: 15_000,
  });
}

async function events(page: Page): Promise<string[]> {
  return page
    .getByTestId(S.hop)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-event') ?? ''));
}

test.describe('the ARP lesson on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3415: the status says it is sending while the packet moves, and the outcome once it rests', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/arp');
    await page.getByTestId(S.arpSend).click();
    await expect(page.getByTestId(S.packet)).toHaveAttribute('data-moving', 'true');
    await expect(page.getByTestId(S.stepStatus)).toHaveText('送っています…');
    await shot(page, `arp-phone-ja-mid-${test.info().project.name}`);
    await packetRests(page);
    await expect(page.getByTestId(S.stepStatus)).toHaveText(
      'Server に届き、返事が Client に戻りました。',
    );
    await shot(page, `arp-phone-ja-end-${test.info().project.name}`);
  });
});

test.describe('the ARP lesson on a desktop', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3422: the "ARP over time" card waits for a step', async ({ page, demoPage }) => {
    await demoPage.goto('/networking/arp');
    await page.getByTestId(S.arpSend).click();
    await packetRests(page);
    await expect(page.getByTestId(S.arpChange)).toHaveCount(0);
    await page.getByTestId(S.stepAction).click();
    await expect(page.getByTestId(S.arpChange)).toContainText('At step 1:');
  });

  test('TC-3423: the second send keeping the tables is predicted first, then revealed', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/arp');
    await page.getByTestId(S.arpSend).click();
    await packetRests(page);
    await expect(page.getByTestId(S.arpSendAgain)).toHaveText(
      '▶ Send again, keeping what they learned',
    );
    await expect(page.getByTestId(S.arpSend)).toHaveText('Clear the tables and send');

    await page.getByTestId(S.arpSendAgain).click();
    await expect(page.getByTestId(S.arpPredict)).toContainText(
      'will the ARP question appear the second time?',
    );
    await page.getByTestId(S.arpPredictNo).click();
    await expect(page.getByTestId(S.arpPredictResult)).toHaveCount(0);
    await shot(page, `arp-desktop-en-predict-mid-${test.info().project.name}`);
    await packetRests(page);
    const result = page.getByTestId(S.arpPredictResult);
    await expect(result).toHaveAttribute('data-right', 'true');
    await expect(result).toContainText('Nobody asked');
    expect(await events(page)).not.toContain('arp-request');
    await shot(page, `arp-desktop-en-predict-end-${test.info().project.name}`);

    await page.getByTestId(S.arpSend).click();
    await packetRests(page);
    await expect(page.getByTestId(S.arpPredictResult)).toHaveCount(0);
    expect(await events(page)).toContain('arp-request');
  });
});

test.describe('the ICMP lesson', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3416: an own send TTL 2 shows no result nor tick until the packet is back; TC-3421: TTLs and the Hop Inspector', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/icmp');
    await page.getByTestId(S.icmpOwnDst('203.0.113.10')).click();
    await page.getByTestId(S.icmpOwnTtl(2)).click();
    await page.getByTestId(S.icmpOwnSend).click();

    await expect(page.getByTestId(S.icmpOwnSending)).toBeVisible();
    await expect(page.getByTestId(S.icmpOwnResult)).toHaveCount(0);
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '0');
    await shot(page, `icmp-desktop-en-mid-${test.info().project.name}`);

    await packetRests(page);
    await expect(page.getByTestId(S.icmpOwnResult)).toHaveAttribute('data-kind', 'time-exceeded');
    await expect(page.getByTestId(S.challenges)).toHaveAttribute('data-reached', '1');
    await expect(page.getByTestId(S.hopBubble)).toContainText('R2 (10.0.1.2)');

    const ttls = page.getByTestId(S.hopTtl);
    await expect(ttls.first()).toHaveText('TTL 2');
    await expect(ttls.filter({ hasText: 'TTL 2→1' })).toHaveCount(1);
    const dropRow = page.getByTestId(S.hop).filter({
      has: page.getByTestId(S.hopTtl).filter({ hasText: 'TTL 1→0 ✗' }),
    });
    await dropRow.click();
    const inspector = page.getByTestId(S.hopInspector);
    await expect(inspector).toContainText('R2');
    await expect(inspector).toContainText('TTL In');
    await shot(page, `icmp-desktop-en-end-${test.info().project.name}`);
  });
});

test.describe('the multi-hop lesson', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3417: the TTL 2 answer and the marked route row wait for the packet; TC-3421: TTLs read 2, 2→1, 1→0 ✗', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    await page.getByTestId(S.ttlUp).click();
    await page.getByTestId(S.ttlSend).click();

    await expect(page.getByTestId(S.ttlSending)).toBeVisible();
    await expect(page.getByTestId(S.ttlAnswer)).toHaveCount(0);
    await shot(page, `multihop-desktop-en-mid-${test.info().project.name}`);

    await expect(page.getByTestId(S.ttlAnswer)).toHaveText(
      'TTL 2: R-2 (172.16.0.2) — time exceeded',
      { timeout: 15_000 },
    );
    await expect(page.getByTestId(S.ttlRoute('router-1'))).toHaveAttribute('aria-pressed', 'true');
    const ttls = await page.getByTestId(S.hopTtl).allTextContents();
    expect(ttls.slice(0, 4)).toEqual(['TTL 2', 'TTL 2', 'TTL 2→1', 'TTL 1→0 ✗']);

    await page
      .getByTestId(S.hop)
      .filter({ has: page.getByTestId(S.hopTtl).filter({ hasText: 'TTL 1→0 ✗' }) })
      .click();
    await expect(page.getByTestId(S.hopInspector)).toContainText('R-2');
    await expect(page.getByTestId(S.hopInspector)).toContainText(/TTL Out\s*0/);
    await shot(page, `multihop-desktop-en-end-${test.info().project.name}`);
  });
});

test.describe('the NAT lesson', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3412: the reply is said as its destination put back, with ports', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/nat');
    await page.getByTestId(SEL.natLesson.sendA).click();
    await packetRests(page);
    await page.getByTestId(S.natSendB).click();
    await packetRests(page);
    await page.getByTestId(S.natReply(1025)).click();
    await packetRests(page);
    const bubble = page.getByTestId(S.hopBubble);
    await expect(bubble).toContainText('203.0.113.1:1025 → 192.168.1.20:54322');
    await expect(bubble).not.toContainText('198.51.100.10 → 198.51.100.10');
    await shot(page, `nat-desktop-en-end-${test.info().project.name}`);
  });
});
