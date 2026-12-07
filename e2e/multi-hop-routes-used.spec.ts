import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-487 — the multi-hop lesson's next hops are on the diagram, and a ping
 * says which route row each router used, marking it in the route table.
 *
 * The tables named 172.16.0.2 and 203.0.113.254, neither of which was drawn
 * (203.0.113.254 belonged to no device), and nothing marked the row a ping used.
 */
const TID = {
  up: 'ttl-ping-up',
  send: 'ttl-ping-send',
  routes: 'ttl-ping-routes',
  none: 'ttl-ping-routes-none',
  routeR1: 'ttl-ping-route-router-1',
  routeR2: 'ttl-ping-route-router-2',
  usedRow: 'route-table-row',
  node: 'topology-node',
};

test.use({ viewportPreset: 'desktop' });

/** Every address drawn as a note on the routers' boxes. */
async function drawnRouterNotes(page: Page): Promise<string> {
  return page.getByTestId(TID.node).evaluateAll((boxes) =>
    boxes
      .flatMap((box) =>
        ['::before', '::after'].map((pseudo) => getComputedStyle(box, pseudo).content),
      )
      .filter((content) => content !== 'none' && content !== 'normal')
      .join(' '),
  );
}

async function pingWithTtl(page: Page, ttl: number): Promise<void> {
  for (let value = 1; value < ttl; value += 1) await page.getByTestId(TID.up).click();
  await page.getByTestId(TID.send).click();
}

test('TC-3205: the router addresses are drawn, and a TTL 3 ping marks the row each router used', async ({
  page,
  lessonPage,
}) => {
  await lessonPage.open('/routing/multi-hop');
  await expect(page.getByTestId(TID.node)).toHaveCount(4);
  const notes = await drawnRouterNotes(page);
  for (const address of ['10.0.0.1', '172.16.0.1', '172.16.0.2', '203.0.113.1']) {
    expect(notes).toContain(address);
  }
  // The route table names no next hop that is not on the diagram.
  await expect(page.getByTestId(TID.usedRow).filter({ hasText: '203.0.113.254' })).toHaveCount(0);

  await pingWithTtl(page, 3);
  const used = page.locator(`[data-testid="${TID.usedRow}"][data-used="true"]`);
  await expect(page.getByTestId(TID.routeR1)).toContainText('R-1 used 203.0.113.0/24 → 172.16.0.2');
  await expect(page.getByTestId(TID.routeR2)).toContainText('R-2 used 203.0.113.0/24 → direct');
  await expect(page.getByTestId(TID.routeR1)).toHaveAttribute('aria-pressed', 'true');
  await expect(used).toHaveCount(1);
  await expect(used).toContainText('203.0.113.0/24');
  await expect(used).toContainText('172.16.0.2');

  await page.getByTestId(TID.routeR2).click();
  await expect(page.getByTestId(TID.routeR2)).toHaveAttribute('aria-pressed', 'true');
  await expect(used).toHaveCount(1);
  await expect(used).toContainText('203.0.113.0/24');
  await expect(used).toContainText('direct');
});

test('TC-3205: a TTL 1 ping says R-1 looked up no route', async ({ page, lessonPage }) => {
  await lessonPage.open('/routing/multi-hop');
  await pingWithTtl(page, 1);
  await expect(page.getByTestId(TID.none)).toContainText('R-1 looked up no route');
  await expect(page.locator(`[data-testid="${TID.usedRow}"][data-used="true"]`)).toHaveCount(0);
});

test.describe('in Japanese', () => {
  test.use({ appLocale: 'ja' });

  test('TC-3208: the multi-hop lesson says in Japanese which row R-1 used', async ({
    page,
    lessonPage,
  }) => {
    await lessonPage.open('/routing/multi-hop');
    await pingWithTtl(page, 3);
    await expect(page.getByTestId(TID.routeR1)).toContainText(
      'R-1 は 203.0.113.0/24 → 172.16.0.2 の行を使用',
    );
  });
});
