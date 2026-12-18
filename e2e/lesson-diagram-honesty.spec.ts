/**
 * REQ-770 to REQ-772 — the diagram shows what the lesson is about, and on a
 * phone it stays in view while the learner reads the result.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

const ARRIVES = { timeout: 20_000 };
const node = (page: Page, id: string) => page.locator(`[data-id="${id}"]`).first();

test.describe('at 1280×720 in English', () => {
  test.use({ appLocale: 'en' });
  test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1280, height: 720 }));

  test('TC-3816: the dual-stack diagram labels the Client and the Server with both addresses', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ipv6');
    for (const [id, v4, v6] of [
      ['client-1', '10.0.1.10', '2001:db8:1::10'],
      ['server-1', '10.0.2.20', '2001:db8:2::20'],
    ] as const) {
      await expect(node(page, id).getByTestId('topology-node-ip')).toHaveText(v4);
      await expect(node(page, id).getByTestId('topology-node-ipv6')).toHaveText(v6);
    }
  });

  test('TC-3818: the LACP drawing shows each member, the flow on it, and the member that failed', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    const fa01 = page.getByTestId('ha-member-fa0-1');
    const fa02 = page.getByTestId('ha-member-fa0-2');
    await expect(fa01).toHaveAttribute('data-state', 'up');
    await expect(fa01).toHaveAttribute('data-flows', 'A');
    await expect(fa02).toHaveAttribute('data-flows', 'B');
    await expect(page.getByTestId('lacp-member')).toContainText('Flow A');
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/1');

    await page.getByTestId('ha-fail-lacp').click();
    await expect(fa01).toHaveAttribute('data-state', 'down');
    await expect(fa01).toHaveAttribute('data-flows', '');
    await expect(fa02).toHaveAttribute('data-flows', 'A B');
    await expect(page.getByTestId('lacp-member')).toContainText('uses fa0/2');
    await expect(page.getByTestId('lacp-flow-b')).toContainText('uses fa0/2');
    // po1 itself stays up on the diagram: one member is left.
    await expect(page.locator('[data-edge-state="down"]')).toHaveCount(0);
  });
});

test.describe('on a phone in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('TC-3816: the dual-stack diagram stays above the text and in view while the echo travels', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ipv6');
    const diagram = page.getByTestId('lesson-diagram');
    await expect(diagram).toBeInViewport();
    const box = (await diagram.boundingBox())!;
    const brief = (await page.getByTestId('lesson-brief').boundingBox())!;
    expect(brief.y).toBeGreaterThanOrEqual(box.y + box.height);

    await page.getByTestId('lesson-actions').getByTestId('ipv6-send-echo').click();
    await expect(page.locator('[data-testid="canvas-packet"][data-moving="true"]')).toBeVisible();
    await expect(diagram).toBeInViewport();
    await expect(page.getByTestId('trace-summary')).toContainText('届いた', ARRIVES);
  });

  test('TC-3818: the LACP drawing says in Japanese which flow each member carries', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ha');
    await page.getByTestId('ha-fail-lacp').click();
    await expect(page.getByTestId('ha-bundle')).toBeInViewport();
    await expect(page.getByTestId('lacp-member')).toContainText('通信 A');
    await expect(page.getByTestId('lacp-member')).toContainText('fa0/2 を使う');
  });

  test('TC-3819: the RSTP tree stays on screen while the ping’s path is read', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/rstp');
    const diagram = page.getByTestId('lesson-diagram');
    await page.getByTestId('rstp-blocked-switch-c-cb').click();
    await page.getByTestId('lesson-actions').getByTestId('rstp-build').click();
    await page.getByTestId('lesson-actions').getByTestId('rstp-ping-ac').click();
    const path = page.getByTestId('rstp-ping-path');
    await expect(path).toContainText('Host C', ARRIVES);
    await path.scrollIntoViewIfNeeded();
    await expect(path).toBeInViewport();
    await expect(diagram).toBeInViewport({ ratio: 1 });

    await page.getByTestId('rstp-guess-cb').click();
    await page.getByTestId('rstp-cut-link').click();
    const result = page.getByTestId('rstp-cut-result');
    await result.scrollIntoViewIfNeeded();
    await expect(result).toBeInViewport();
    await expect(diagram).toBeInViewport({ ratio: 1 });
  });
});
