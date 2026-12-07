import { expect, test } from './fixtures/harness';

/**
 * REQ-488 — the OSPF convergence lesson draws the addresses its tables name,
 * names the router behind each next hop, and marks the row a probe used.
 *
 * The tables and R1's card named 10.0.12.2 and 10.0.13.2, which appeared
 * nowhere on the diagram, and no row said which one the probe had used.
 */
const TID = {
  sendProbe: 'ospf-send-probe',
  r1Card: 'ospf-r1-route',
  tabR3: 'ospf-route-tab-r3',
  tabR1: 'ospf-route-tab-r1',
  usedMark: 'ospf-route-row-used',
  c2Row: 'ospf-route-row-10.4.0.0/24',
  node: 'topology-node',
};

test.use({ viewportPreset: 'desktop' });

test('TC-3207: addresses are drawn, next hops name their router, and the probe’s row is marked', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/routing/ospf-convergence');
  await demoPage.dismissBrief();
  await expect(page.getByTestId(TID.node)).toHaveCount(6);

  const notes = await page
    .getByTestId(TID.node)
    .evaluateAll((boxes) => boxes.map((box) => getComputedStyle(box, '::after').content).join(' '));
  for (const address of ['10.0.12.1', '10.0.12.2', '10.0.13.2']) expect(notes).toContain(address);

  await expect(page.getByTestId(TID.r1Card)).toContainText('10.0.12.2 (R2)');
  await expect(page.getByTestId(TID.usedMark)).toHaveCount(0);

  await page.getByTestId(TID.sendProbe).first().click();
  await expect(page.getByTestId(TID.c2Row)).toHaveAttribute('data-used', 'true');
  await expect(page.getByTestId(TID.c2Row)).toContainText('used by the probe');
  await expect(page.getByTestId(TID.c2Row)).toContainText('10.0.12.2 (R2)');

  // R3 is not on the probe's path: its table marks nothing.
  await page.getByTestId(TID.tabR3).click();
  await expect(page.getByTestId(TID.usedMark)).toHaveCount(0);
  await page.getByTestId(TID.tabR1).click();
  await expect(page.getByTestId(TID.usedMark)).toHaveCount(1);
});
