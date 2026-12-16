import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-372 — RSTP roles, the alternate port taking over, and MST instances (TC-1783). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** The roles, the ping and the cut follow the first question (REQ-662). */
async function buildTree(page: Page, port = 'switch-c-cb') {
  await page.getByTestId(`rstp-blocked-${port}`).click();
  await page.getByTestId('rstp-build').click();
}

test('TC-3584, TC-3585: no role or blocked link shows before the answer, and the ping’s path waits for the packet', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/rstp');
  await expect(page.getByTestId('rstp-build')).toBeDisabled();
  await expect(page.getByTestId('rstp-roles')).toHaveCount(0);
  await expect(page.getByTestId('rstp-ping-ac')).toHaveCount(0);
  await expect(page.getByTestId('rstp-cut')).toHaveCount(0);
  await expect(page.getByTestId('rstp-mst')).toHaveCount(0);

  await buildTree(page, 'switch-b-bc');
  await expect(page.getByTestId('rstp-blocked-verdict')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('rstp-roles').locator('[data-port="switch-c:cb"]')).toHaveAttribute(
    'data-role',
    'alternate',
  );

  const ping = page.getByTestId('rstp-ping-ac');
  await ping.click();
  await expect(ping).toHaveText('送信中…');
  await expect(page.getByTestId('rstp-ping-path')).toHaveCount(0);
  await expect(page.getByTestId('rstp-ping-path')).toHaveAttribute('data-status', 'delivered', {
    timeout: 20_000,
  });
});

test('TC-1783: predict, cut A–C, see C’s alternate take over; each MST instance rests another link', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/rstp');
  await buildTree(page);
  const roles = page.getByTestId('rstp-roles');
  await expect(roles.locator('[data-role="alternate"]')).toHaveCount(1);
  await expect(page.getByTestId('rstp-cut-link')).toBeDisabled();

  await page.getByTestId('rstp-guess-cb').click();
  await page.getByTestId('rstp-cut-link').click();
  const result = page.getByTestId('rstp-cut-result');
  await expect(result).toHaveAttribute('data-right', 'true');
  await expect(
    page.getByTestId('rstp-roles-after').locator('[data-port="switch-c:cb"]'),
  ).toHaveAttribute('data-role', 'root');
  await expect(result).toContainText('30〜50 秒');
  await page.getByTestId('rstp-restore').click();

  await page.getByTestId('rstp-mst-1').click();
  await expect(page.getByTestId('rstp-mst-blocked')).toContainText('B–C');
  await page.getByTestId('rstp-mst-2').click();
  await expect(page.getByTestId('rstp-mst-blocked')).toContainText('A–C');
});

/** REQ-449 — the first challenge is reached by what the engine did: A → C delivered with A–C cut. */
test('TC-2877: the goals show from the start; a ping with the A–C link cut goes through Switch B and reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/rstp');
  await buildTree(page);
  // The card is there before any ping (X5), and nothing is reached yet.
  const first = page.getByTestId('challenge-take-over');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('rstp-ping-ac').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-take-over-hint')).toHaveCount(0);
  await page.getByTestId('challenge-take-over-hint-button').click();
  await expect(page.getByTestId('challenge-take-over-hint')).toBeVisible();
  await page.getByTestId('rstp-guess-cb').click();
  await page.getByTestId('rstp-cut-link').click();
  await page.getByTestId('rstp-ping-ac').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-take-over-why')).toContainText(
    'Host A → Switch A → Switch B → Switch C → Host C',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

/** REQ-449 — in an MST instance the roles table is that instance's, and the detour is explained by it. */
test('TC-3045: instance 2 shows its own roles and root, and its A → C detour names instance 2 (VLAN 20)', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/rstp');
  await buildTree(page);
  const tree = page.getByTestId('rstp-roles-tree');
  const roles = page.getByTestId('rstp-roles');
  await expect(tree).toContainText('CIST');
  await expect(roles.locator('[data-port="switch-c:cb"]')).toHaveAttribute(
    'data-role',
    'alternate',
  );

  await page.getByTestId('rstp-mst-2').click();
  await expect(tree).toContainText('MST インスタンス 2（VLAN 20）');
  await expect(tree).toContainText('ルート：Switch B');
  await expect(roles.locator('[data-port="switch-c:ca"]')).toHaveAttribute(
    'data-role',
    'alternate',
  );
  await expect(roles.locator('[data-port="switch-c:cb"]')).toHaveAttribute('data-role', 'root');

  await page.getByTestId('rstp-ping-ac').click();
  const detour = page.getByTestId('challenge-mst-detour');
  await expect(detour).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-mst-detour-why')).toContainText(
    'MST インスタンス 2（VLAN 20）',
  );
  await expect(page.getByTestId('challenge-mst-detour-why')).toContainText(
    'Switch C fa0/1（→ Switch A）が遮断されます',
  );
});
