import type { Page } from '@playwright/test';
import { expect, test, VIEWPORTS } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3146..TC-3148 — the ARP exchange is drawn as part of the packet's
 * journey (REQ-454). A learner pressed Send in the ARP lesson and saw the dot
 * go straight Client → Router → Server, exactly as on a send that asked
 * nothing; the course's step 3 said in words that its picture left the
 * question out.
 */
const IDS = {
  send: 'demo-primary-action',
  sendAgain: 'arp-send-again',
  predictNo: 'arp-predict-no',
  stepControls: 'arp-step-controls',
  step: 'demo-step-action',
  routerTable: 'arp-table-router-1',
  packet: 'canvas-packet',
} as const;

/**
 * Starts recording, until `stopRecording`, what the diagram says at the stops
 * of the journey (`kind@device`, in the order first seen) and the devices a
 * copy of the packet was seen travelling to.
 */
async function startRecording(page: Page) {
  await page.evaluate(() => {
    const record = { said: [] as string[], copies: [] as string[], running: true };
    (window as unknown as { __journey: typeof record }).__journey = record;
    const look = () => {
      if (!record.running) return;
      document.querySelectorAll('[data-testid="canvas-stop-bubble"]').forEach((bubble) => {
        const key = `${bubble.getAttribute('data-kind')}@${bubble.getAttribute('data-at')}`;
        if (!record.said.includes(key)) record.said.push(key);
      });
      document.querySelectorAll('[data-testid="canvas-packet-copy"]').forEach((copy) => {
        const to = copy.getAttribute('data-to') ?? '';
        if (Number(getComputedStyle(copy).opacity) > 0 && !record.copies.includes(to)) {
          record.copies.push(to);
        }
      });
      requestAnimationFrame(look);
    };
    look();
  });
}

/** Waits for the packet to come to rest, and returns what was recorded on the way. */
async function journeyRecorded(page: Page) {
  const marker = page.getByTestId(IDS.packet);
  await expect(marker).toHaveAttribute('data-moving', 'true');
  await expect(marker).toHaveAttribute('data-moving', 'false', { timeout: 15_000 });
  return page.evaluate(() => {
    const record = (
      window as unknown as { __journey: { said: string[]; copies: string[]; running: boolean } }
    ).__journey;
    record.running = false;
    return { said: record.said, copies: record.copies };
  });
}

test.describe('the ARP lesson draws the question and the answer', () => {
  test.use({ viewportPreset: 'desktop' });

  test('TC-3146: the first send asks and is answered on the diagram; a send keeping the tables does not', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.wide);
    await demoPage.goto('/networking/arp');
    await demoPage.dismissBrief();

    await startRecording(page);
    await page.getByTestId(IDS.send).click();
    const first = await journeyRecorded(page);
    // The Client asks for the Router, the Router answers; then the Router asks for the Server.
    expect(first.said).toEqual([
      'arpRequest@client-1',
      'arpReply@router-1',
      'arpRequest@router-1',
      'arpReply@server-1',
    ]);
    await expect(page.getByTestId(IDS.packet)).toHaveAttribute('data-at', 'client-1');

    await startRecording(page);
    await page.getByTestId(IDS.sendAgain).click();
    // The second send is predicted first (REQ-595).
    await page.getByTestId(IDS.predictNo).click();
    const again = await journeyRecorded(page);
    expect(again.said).toEqual([]);
  });

  test('TC-3147: after a send the tables show what was learned, the diagram shows the addresses asked for, and stepping is at hand', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.wide);
    await demoPage.goto('/networking/arp');
    await demoPage.dismissBrief();
    await page.getByTestId(IDS.send).click();

    const router = page.getByTestId(IDS.routerTable);
    await expect(router).toContainText('203.0.113.10');
    await expect(router).toContainText('10.0.0.10');

    // The Router's two sides, and each host's MAC, drawn under the boxes.
    const note = (id: string, pseudo: '::before' | '::after') =>
      page
        .locator(`[data-id="${id}"] [data-testid="topology-node"]`)
        .evaluate((box, which) => getComputedStyle(box, which).content, pseudo);
    expect(await note('router-1', '::before')).toContain('10.0.0.1');
    expect(await note('router-1', '::before')).toContain('MAC 00:00:00:01:00:00');
    expect(await note('router-1', '::after')).toContain('203.0.113.1');
    expect(await note('client-1', '::after')).toMatch(/MAC 02:/);
    expect(await note('server-1', '::after')).toMatch(/MAC 02:/);

    // The step button sits in the Controls card, on screen right after the send.
    const step = page.getByTestId(IDS.stepControls).getByTestId(IDS.step);
    await expect(step).toBeVisible();
    await expect(step).toBeInViewport();
  });

  test('TC-3360: the steps listed while stepping stay inside their card and do not cover the note below', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.wide);
    await demoPage.goto('/networking/arp');
    await demoPage.dismissBrief();
    await page.getByTestId(IDS.send).click();

    const card = page.getByTestId(IDS.stepControls);
    const step = card.getByTestId(IDS.step);
    for (let i = 0; i < 6 && (await step.isEnabled()); i += 1) await step.click();

    const note = await page.getByTestId('arp-remember-note').boundingBox();
    if (!note) throw new Error('the note under the step card is not on screen');
    // What is drawn of the steps ends where the card ends, above the note:
    // a card that does not clip draws all of its content.
    const visibleBottom = await card.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return getComputedStyle(el).overflowY === 'visible'
        ? Math.max(box.bottom, box.top + el.scrollHeight)
        : box.bottom;
    });
    expect(visibleBottom).toBeLessThanOrEqual(note.y + 0.5);
    // The step button is still reachable after the list has grown.
    await expect(step).toBeVisible();
  });
});

test.describe('the course draws the question and its copy', () => {
  test.use({ appLocale: 'en' });

  test('TC-3148: step 3 sends a copy to PC-C, which throws it away, on the first send only', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem('course-test-seeded') === null) {
        window.sessionStorage.setItem('course-test-seeded', '1');
        window.localStorage.setItem('netlab-course-step', '2');
      }
    });
    await demoPage.goto('/course');
    await expect(page.getByTestId(SEL.course.progress)).toContainText('3');

    await startRecording(page);
    // Step 3 asks whether PC-C gets the packet before it is sent (REQ-586).
    await page.getByTestId(SEL.course.predict('no')).click();
    await page.getByTestId(SEL.course.send).click();
    const first = await journeyRecorded(page);
    expect(first.copies).toEqual(['pc-c']);
    expect(first.said).toEqual(['arpRequest@pc-a', 'notForMe@pc-c', 'arpReply@pc-b']);

    await startRecording(page);
    await page.getByTestId(SEL.course.send).click();
    const again = await journeyRecorded(page);
    expect(again).toEqual({ said: [], copies: [] });
  });
});
