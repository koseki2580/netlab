import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-475, REQ-476 — the DHCP/DNS lesson shows the broadcast reaching every
 * device on the LAN, and no result before the message that produces it.
 *
 * A learner review found the DISCOVER drawn to DHCP Server alone, its link
 * running through DNS Server's box, and the leased address and DNS's answer
 * shown at the first message, while the panel still said "no address yet".
 */
const PATH = '/services/dhcp-dns';

/** What the lesson draws beside a device: a ::before or ::after of its box. */
async function drawnBeside(page: Page, nodeId: string, pseudo: '::before' | '::after') {
  return page
    .locator(`[data-id="${nodeId}"] [data-testid="topology-node"]`)
    .evaluate((node, which) => getComputedStyle(node, which).content, pseudo);
}

test.describe('in English', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3182: the broadcast is heard by everyone, and the address shows once the ACK has arrived', async ({
    page,
    lessonPage,
  }) => {
    const lesson = lessonPage.using({ position: page.getByTestId('step-exchange-position') });
    await lesson.open(PATH);
    await page.getByTestId('dhcp-run').click();
    await expect(page.getByTestId('step-exchange-position')).toContainText('DHCP DISCOVER');

    // At DISCOVER: no result yet, and the card says when it comes.
    await expect(page.getByTestId('dhcp-result')).toHaveCount(0);
    await expect(page.getByTestId('dhcp-result-pending')).toContainText(
      'comes with the last message, ACK',
    );
    expect(await drawnBeside(page, 'dhcp-client', '::after')).toBe('none');

    // The journey drawn whole: the copies reached DNS Server and Web Server.
    const broadcast = page.getByTestId('dhcp-broadcast');
    await expect(broadcast).toContainText('Broadcast: everyone on the LAN hears it');
    await expect(broadcast).toContainText('DNS Server and Web Server');
    expect(await drawnBeside(page, 'dns-server', '::before')).toContain('not a DHCP server');
    expect(await drawnBeside(page, 'web-server', '::before')).toContain('not a DHCP server');
    expect(await drawnBeside(page, 'dhcp-server', '::before')).toBe('none');

    // Stepped from the start: nothing is marked until the message is past SW-1.
    await lesson.stepOnce();
    await expect(broadcast).toHaveCount(0);
    expect(await drawnBeside(page, 'dns-server', '::before')).toBe('none');
    await lesson.stepUntil(async () => (await broadcast.count()) > 0, { max: 3 });
    expect(await drawnBeside(page, 'dns-server', '::before')).toContain('not a DHCP server');

    // Still no address before the ACK has arrived.
    await lesson.stepUntil(async () => (await lesson.readPosition()).includes('DHCP ACK'));
    await expect(page.getByTestId('dhcp-result')).toHaveCount(0);
    await lesson.stepToEnd();
    await expect(page.getByTestId('dhcp-result')).toContainText('192.168.1.101');
    await expect(page.getByTestId('dhcp-result-pending')).toHaveCount(0);
    expect(await drawnBeside(page, 'dhcp-client', '::after')).toContain('192.168.1.101');
  });

  test('TC-3184: no link is drawn through a device that is not one of its ends', async ({
    page,
    lessonPage,
  }) => {
    await lessonPage.open(PATH);
    await page.getByTestId('dhcp-run').click();
    const nodes = page.locator('[data-testid="topology-node"]');
    await expect(nodes).toHaveCount(5);
    const crossings = await page.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll('[data-testid="topology-node"]')).map(
        (node) => {
          const box = node.getBoundingClientRect();
          const id = node.closest('[data-id]')?.getAttribute('data-id') ?? '?';
          // Inset, so a link that ends on the box's edge is not counted.
          return { id, l: box.left + 4, r: box.right - 4, t: box.top + 4, b: box.bottom - 4 };
        },
      );
      const found: string[] = [];
      const paths = Array.from(document.querySelectorAll<SVGPathElement>('.netlab-edge path'));
      for (const path of paths) {
        const matrix = path.getScreenCTM();
        const length = path.getTotalLength();
        if (!matrix || !(length > 0)) continue;
        for (let at = 0; at <= length; at += 2) {
          const local = path.getPointAtLength(at);
          const x = matrix.a * local.x + matrix.c * local.y + matrix.e;
          const y = matrix.b * local.x + matrix.d * local.y + matrix.f;
          for (const box of boxes) {
            if (x > box.l && x < box.r && y > box.t && y < box.b) found.push(box.id);
          }
        }
      }
      return { paths: paths.length, through: [...new Set(found)] };
    });
    expect(crossings.paths, 'the links are drawn').toBeGreaterThanOrEqual(4);
    expect(crossings.through).toEqual([]);
  });
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

  test("TC-3183: DNS's answer shows once DNS RESPONSE has arrived", async ({
    page,
    lessonPage,
  }) => {
    const lesson = lessonPage.using({ position: page.getByTestId('step-exchange-position') });
    await lesson.open(PATH);
    await page.getByTestId('dhcp-run').click();
    await page.getByTestId('dns-run').click();
    await expect(page.getByTestId('step-exchange-position')).toContainText('DNS QUERY');

    await expect(page.getByTestId('dns-result')).toHaveCount(0);
    await expect(page.getByTestId('dns-result-pending')).toContainText('DNS RESPONSE');
    await lesson.stepUntil(async () => (await lesson.readPosition()).includes('DNS RESPONSE'));
    await expect(page.getByTestId('dns-result')).toHaveCount(0);
    await lesson.stepUntil(async () => (await page.getByTestId('dns-result').count()) > 0, {
      max: 4,
    });
    // The answer arrives with the RESPONSE, before the connection is opened.
    expect(await lesson.readPosition()).toContain('DNS RESPONSE');
    const answer = page.getByTestId('dns-result');
    await expect(answer).toContainText('web.example.com');
    await expect(answer).toContainText('192.168.1.10');
    await expect(page.getByTestId('dns-result-pending')).toHaveCount(0);
  });
});
