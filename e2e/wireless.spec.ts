import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** A play of the air takes under three seconds. */
const PLAYED = { timeout: 15_000 };

test(
  'TC-3589: the join passes data only after M4; two hidden stations are predicted, collide, then RTS/CTS saves both',
  { tag: '@smoke' },
  async ({ page, demoPage }) => {
    await demoPage.goto('/networking/wireless');

    const state = page.getByTestId(SEL.demo.wirelessAssociation);
    const next = page.getByTestId('wireless-join-next');
    for (let frame = 1; frame <= 8; frame += 1) await next.click();
    await expect(state).toContainText('data is blocked');
    await next.click();
    await expect(state).toContainText('connected: data passes');
    await expect(page.getByTestId(SEL.demo.wpaMessages)).toContainText('M1 M2 M3 M4');

    const before = await page.getByTestId(SEL.demo.wirelessLoss).textContent();
    await page.getByTestId(SEL.demo.stationDistance).fill('300');
    await expect(page.getByTestId(SEL.demo.wirelessLoss)).not.toHaveText(before ?? '');

    const play = page.getByTestId('wireless-air-play');
    const result = page.getByTestId(SEL.demo.hiddenNode);
    await expect(play).toBeDisabled();
    await expect(page.getByTestId('wireless-rts-cts')).toHaveCount(0);
    await page.getByTestId('wireless-air-guess-wait').click();
    await play.click();
    await expect(play).toHaveText('On the air…');
    await expect(result).toHaveCount(0);
    await expect(result).toContainText('Collision: Station A, Station B', PLAYED);
    await expect(page.getByTestId('wireless-air-guess-wait')).toContainText('✗');

    const goal = page.getByTestId('challenge-hidden-but-through');
    await expect(goal).toHaveAttribute('data-reached', 'false');
    await page.getByTestId('wireless-rts-cts').click();
    await play.click();
    await expect(result).toContainText('No collision', PLAYED);
    await expect(page.getByTestId('wireless-air-verdict')).toContainText('NAV');
    await expect(goal).toHaveAttribute('data-reached', 'true');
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
  // The rule break follows the question, then B is moved within A's reach.
  await expect(page.getByTestId(`${id}-toggle`)).toHaveCount(0);
  await page.getByTestId('wireless-air-guess-collide').click();
  await page.getByTestId('wireless-air-play').click();
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText('Collision:', PLAYED);
  await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
  await page.getByTestId('wireless-air-play').click();
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText('No collision', PLAYED);
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-hidden-fixed`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(panel).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('wireless-rule-off')).toContainText('Rule off');
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText(
    'Collision: Station A, Station B',
    PLAYED,
  );
  // The hidden-node toggle stays available: both layouts collide without the rule.
  await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
  await page.getByTestId('wireless-air-play').click();
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText(
    'Collision: Station A, Station B',
    PLAYED,
  );
  await page.getByTestId(SEL.demo.hiddenNodeToggle).click();
  await page.getByTestId(`${id}-show`).click();
  await expect(panel).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('wireless-rule-off')).toHaveCount(0);
  await expect(panel).toHaveAttribute('data-broken', 'false');
  await expect(page.getByTestId(SEL.demo.hiddenNode)).toContainText('No collision', PLAYED);
});
