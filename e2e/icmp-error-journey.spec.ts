import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-510..512 — the network's answer is drawn coming back. A learner sent
 * TTL 2 in the ICMP lesson: the panel said "R2 (10.0.1.2) → Host A: Time
 * Exceeded", but the dot stopped at R2 with "Dropped here" and the Time
 * Exceeded never moved; the timeline said `ttl-exceeded`; and no router on
 * the picture carried the address the result named.
 */
const IDS = {
  packet: 'canvas-packet',
  bubble: 'canvas-hop-bubble',
  node: 'topology-node',
  hop: 'trace-hop',
} as const;

/** Records, until the packet rests, what the diagram says at the stops on the way (`kind@device`). */
async function startRecording(page: Page) {
  await page.evaluate(() => {
    const record = { said: [] as string[], texts: [] as string[], running: true };
    (window as unknown as { __journey: typeof record }).__journey = record;
    const look = () => {
      if (!record.running) return;
      document.querySelectorAll('[data-testid="canvas-stop-bubble"]').forEach((bubble) => {
        const key = `${bubble.getAttribute('data-kind')}@${bubble.getAttribute('data-at')}`;
        if (!record.said.includes(key)) {
          record.said.push(key);
          record.texts.push(bubble.textContent ?? '');
        }
      });
      requestAnimationFrame(look);
    };
    look();
  });
}

async function journeyRecorded(page: Page) {
  const marker = page.getByTestId(IDS.packet);
  await expect(marker).toHaveAttribute('data-moving', 'true');
  await expect(marker).toHaveAttribute('data-moving', 'false', { timeout: 15_000 });
  return page.evaluate(() => {
    const record = (
      window as unknown as { __journey: { said: string[]; texts: string[]; running: boolean } }
    ).__journey;
    record.running = false;
    return { said: record.said, texts: record.texts };
  });
}

async function sendTtl2(page: Page) {
  await page.getByTestId('icmp-own-dst-203.0.113.10').click();
  await page.getByTestId('icmp-own-ttl-2').click();
  await startRecording(page);
  await page.getByTestId('icmp-own-send').click();
}

/** Every note drawn on the device boxes as generated content. */
async function drawnNotes(page: Page): Promise<string> {
  return page.getByTestId(IDS.node).evaluateAll((boxes) =>
    boxes
      .flatMap((box) =>
        ['::before', '::after'].map((pseudo) => getComputedStyle(box, pseudo).content),
      )
      .filter((content) => content !== 'none' && content !== 'normal')
      .join(' '),
  );
}

test.use({ viewportPreset: 'desktop' });

test('TC-3254: a TTL 2 send stops at R2, and the Time Exceeded travels back to Host A', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/icmp');
  await sendTtl2(page);
  const journey = await journeyRecorded(page);
  expect(journey.said).toEqual(['drop@router-r2']);
  expect(journey.texts[0]).toContain('TTL');
  await expect(page.getByTestId(IDS.packet)).toHaveAttribute('data-at', 'host-a');
  const bubble = page.getByTestId(IDS.bubble);
  await expect(bubble).toHaveAttribute('data-kind', 'icmpError');
  await expect(bubble).toHaveAttribute('data-at', 'host-a');
  // The router is named with the address it sent the error from (REQ-592).
  await expect(bubble).toHaveText('R2 (10.0.1.2) sent ICMP Time Exceeded back to Host A');
  // The timeline says the drop in words.
  const dropRow = page.locator(`[data-testid="${IDS.hop}"][data-event="drop"]`);
  await expect(dropRow).toContainText('its TTL (lifetime) ran out');
  await expect(dropRow).not.toContainText('ttl-exceeded');
});

test('TC-3256: the routers carry the addresses the results name', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/icmp');
  await expect(page.getByTestId(IDS.node)).toHaveCount(4);
  // The notes are drawn once the boxes are: read until they are there.
  for (const address of ['10.0.0.1', '10.0.1.1', '10.0.1.2', '203.0.113.1']) {
    await expect.poll(() => drawnNotes(page)).toContain(address);
  }
  await demoPage.goto('/tools/terminal');
  await expect(page.getByTestId(IDS.node).first()).toBeVisible();
  for (const address of ['10.0.1.1', '10.0.2.1']) {
    await expect.poll(() => drawnNotes(page)).toContain(address);
  }
});

test('TC-3257: a traceroute probe that ran out of TTL is drawn coming back to the client', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/tools/terminal');
  await expect(page.getByTestId('terminal-loading')).toHaveCount(0);
  await page.getByTestId('terminal-screen').click();
  await page.keyboard.type('traceroute 10.0.2.80');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('terminal-transcript')).toContainText('10.0.2.80');
  // The first probe: TTL 1, which the router answers with Time Exceeded.
  await page.getByTestId('trace-selector-chip').first().click();
  const bubble = page.getByTestId(IDS.bubble);
  await expect(bubble).toHaveAttribute('data-kind', 'icmpError');
  await expect(bubble).toHaveText(
    /^router \(\d+\.\d+\.\d+\.\d+\) sent ICMP Time Exceeded back to client$/,
  );
  await expect(page.getByTestId(IDS.packet)).toHaveAttribute('data-at', 'client');
  const dropRow = page.locator(`[data-testid="${IDS.hop}"][data-event="drop"]`);
  await expect(dropRow.first()).toContainText('its TTL (lifetime) ran out');
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3255: the bubble at Host A says in Japanese that R2 sent the Time Exceeded back', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/icmp');
    await sendTtl2(page);
    await journeyRecorded(page);
    await expect(page.getByTestId(IDS.bubble)).toHaveText(
      'R2 (10.0.1.2) が ICMP Time Exceeded（時間超過）を Host A に送り返しました',
    );
  });
});
