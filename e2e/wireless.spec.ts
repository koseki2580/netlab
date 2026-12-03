import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test(
  'wireless demo shows RSSI loss, WPA2 messages, and hidden-node collision',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/wireless');

    await expect(page.getByTestId(SEL.demo.wirelessAssociation)).toContainText('connected');
    await expect(page.getByTestId(SEL.demo.wpaMessages)).toContainText('M1 M2 M3 M4');

    const before = await page.getByTestId(SEL.demo.wirelessLoss).textContent();
    await page.getByTestId(SEL.demo.stationDistance).fill('300');
    await expect(page.getByTestId(SEL.demo.wirelessLoss)).not.toHaveText(before ?? '');

    await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
    await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText(
      'Collision: Station A, Station B',
    );
  },
);

test('TC-2981: an estimate first, then 176 m reaches the farthest 0% loss and 177 m does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wireless');
  const first = page.getByTestId('challenge-zero-loss-edge');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-zero-loss-edge-hint')).toHaveCount(0);
  await page.getByTestId('challenge-zero-loss-edge-hint-button').click();
  await expect(page.getByTestId('challenge-zero-loss-edge-hint')).toBeVisible();
  await page.getByTestId('challenge-zero-loss-edge-estimate-input').fill('150');
  await page.getByTestId('challenge-zero-loss-edge-estimate-set').click();
  await page.getByTestId(SEL.demo.stationDistance).fill('177');
  await expect(page.getByTestId(SEL.demo.wirelessLoss)).toContainText('1%');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId(SEL.demo.stationDistance).fill('176');
  await expect(page.getByTestId(SEL.demo.wirelessLoss)).toContainText('0%');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-zero-loss-edge-why')).toBeVisible();
  await expect(page.getByTestId('challenge-zero-loss-edge-estimate-result')).toHaveAttribute(
    'data-close',
    'false',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3011: with carrier sense off, stations that hear each other collide too, the CSMA/CA panel says the rule is off, and restoring it clears the collision', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/wireless');
  const id = 'rulebreak-wireless-carrier-sense';
  const panel = page.getByTestId('wireless-csma');
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText('No collision');
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-hidden-fixed`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(panel).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('wireless-rule-off')).toContainText('Rule off');
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText(
    'Collision: Station A, Station B',
  );
  // The hidden-node toggle stays available: both layouts collide without the rule.
  await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText(
    'Collision: Station A, Station B',
  );
  await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
  await page.getByTestId(`${id}-show`).click();
  await expect(panel).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('wireless-rule-off')).toHaveCount(0);
  await expect(panel).toHaveAttribute('data-broken', 'false');
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText('No collision');
});
