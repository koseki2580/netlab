import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test('high availability demo fails over VRRP and rehashes LACP members', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ha');

  await expect(page.getByTestId(SEL.demo.vrrpMaster)).toContainText('R1');
  await expect(page.getByTestId(SEL.demo.memberCount)).toContainText('2 active member');

  await page.getByTestId('ha-guess-gap-three').click();
  await page.getByTestId('ha-send').click();
  // R2 waits for its Master Down timer, about 3.6 s (REQ-643).
  await expect(page.getByTestId(SEL.demo.vrrpMaster)).toContainText('R2', { timeout: 15_000 });

  // The member is predicted before it is failed (REQ-794).
  await page.getByTestId('ha-lacp-guess-a-fa0-1').click();
  await page.getByTestId('ha-lacp-guess-b-fa0-2').click();
  await page.getByTestId('ha-lacp-send').click();
  await page.getByTestId('ha-lacp-guess-moved-fa0-2').click();
  await page.getByTestId('ha-lacp-fail-send').click();
  await expect(page.getByTestId(SEL.demo.memberCount)).toContainText('1 active member');
  await expect(page.getByTestId(SEL.demo.lacpMember)).toContainText('fa0/2');
});

test('TC-3105: R2 becomes master with R1 up at priority 150 after an estimate, and the challenge is reached', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ha');
  const first = page.getByTestId('challenge-r2-takes-over');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-r2-takes-over-hint')).toHaveCount(0);
  await page.getByTestId('challenge-r2-takes-over-hint-button').click();
  await expect(page.getByTestId('challenge-r2-takes-over-hint')).toBeVisible();
  await page.getByTestId('challenge-r2-takes-over-estimate-input').fill('151');
  await page.getByTestId('challenge-r2-takes-over-estimate-set').click();

  await page.getByTestId('ha-r2-priority').fill('149');
  await expect(page.getByTestId(SEL.demo.vrrpMaster)).toContainText('R1');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('ha-r2-priority').fill('150');
  await expect(page.getByTestId(SEL.demo.vrrpMaster)).toContainText('R2');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-r2-takes-over-why')).toBeVisible();
  await expect(page.getByTestId('challenge-r2-takes-over-estimate-result')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
