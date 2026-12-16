import { expect, test } from './fixtures/harness';

/** REQ-442 — Q-in-Q: predict the core frame size, who receives a broadcast, and the VLAN space (TC-2547, TC-2548). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2547: the S-tag makes a 1522-byte frame 1526 bytes in the core, and a 1522-byte core leaves 1496 bytes of payload', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qinq');
  await expect(page.getByTestId('qq-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('qq-hops')).toHaveCount(0);
  await page.getByTestId('qq-guess-plus-header').click();
  await page.getByTestId('qq-reveal-button').click();
  await expect(page.getByTestId('qq-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('qq-reveal')).toHaveAttribute('data-bytes', '1526');
  await expect(page.getByTestId('qq-hop-PE1-P')).toHaveAttribute('data-tags', 'S100/C10');
  await expect(page.getByTestId('qq-hop-PE2-A2')).toHaveAttribute('data-bytes', '1522');
  await expect(page.getByTestId('qq-fit')).toHaveAttribute('data-max-payload', '1500');
  await page.getByTestId('qq-core-1522').click();
  await expect(page.getByTestId('qq-fit')).toHaveAttribute('data-max-payload', '1496');
  await page.getByTestId('qq-payload').fill('1000');
  await expect(page.getByTestId('qq-hop-PE1-P')).toHaveAttribute('data-bytes', '1026');
});

test('TC-2548, TC-3593: two customers on VLAN 10 stay apart by S-VLAN, leak on one shared VLAN, and two tags give 16 760 836 VLANs', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qinq');
  await expect(page.getByTestId('qq-who-reveal-button')).toBeDisabled();
  await page.getByTestId('qq-who-guess-dropped').click();
  await page.getByTestId('qq-who-reveal-button').click();
  await expect(page.getByTestId('qq-who-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('qq-who-reveal')).toHaveAttribute('data-delivered', 'A2');
  // TC-3593: who receives it in one shared VLAN is left for the learner to see.
  await expect(page.getByTestId('qq-who-reveal')).not.toContainText('B2');
  await page.getByTestId('qq-customer-B').click();
  await expect(page.getByTestId('qq-delivered')).toHaveAttribute('data-delivered', 'B2');
  await expect(page.getByTestId('qq-delivered')).toHaveAttribute('data-core-tags', 'S200/C10');
  await page.getByTestId('qq-mode-shared-vlan').click();
  await expect(page.getByTestId('qq-delivered')).toHaveAttribute('data-delivered', 'A2,B2');
  await expect(page.getByTestId('qq-delivered')).toHaveAttribute('data-core-tags', 'C10');

  await expect(page.getByTestId('qq-count-reveal-button')).toBeDisabled();
  await page.getByTestId('qq-count-guess-two-spaces').click();
  await page.getByTestId('qq-count-reveal-button').click();
  await expect(page.getByTestId('qq-count-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('qq-count-reveal')).toHaveAttribute('data-count', '16760836');
});

test('TC-2655, TC-2819: after the reveals, a 1496-byte payload on the 1522-byte core reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qinq');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('qq-guess-plus-tag').click();
  await page.getByTestId('qq-reveal-button').click();
  await page.getByTestId('qq-who-guess-own').click();
  await page.getByTestId('qq-who-reveal-button').click();
  const first = page.getByTestId('challenge-fill-core');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-fill-core-hint')).toHaveCount(0);
  await page.getByTestId('challenge-fill-core-hint-button').click();
  await expect(page.getByTestId('challenge-fill-core-hint')).toBeVisible();
  await expect(page.getByTestId('challenge-fill-core-estimate-question')).toHaveText(
    'まず予想：コアが 1522 バイトまでのとき、2 つのタグを付けたままコアを通れる A1 の最大のペイロードは何バイト？',
  );
  await page.getByTestId('challenge-fill-core-estimate-input').fill('1500');
  await page.getByTestId('challenge-fill-core-estimate-set').click();
  await page.getByTestId('qq-core-1522').click();
  await page.getByTestId('qq-payload').fill('1496');
  await expect(page.getByTestId('qq-hop-PE1-P')).toHaveAttribute('data-bytes', '1522');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-fill-core-why')).toBeVisible();
  await expect(page.getByTestId('challenge-fill-core-estimate-result')).toBeVisible();
  // 1500 is high: the explanation is the one for a forgotten S-tag.
  await expect(page.getByTestId('challenge-fill-core-estimate-result')).toContainText('1526');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2856: with the S-tag push off, B1’s broadcast crosses the core as C-VLAN 10 alone and reaches A2 and B2; the tabs lock and restoring returns the learner’s view', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/qinq');
  await page.getByTestId('qq-who-guess-own').click();
  await page.getByTestId('qq-who-reveal-button').click();
  const delivered = page.getByTestId('qq-delivered');
  await expect(delivered).toHaveAttribute('data-delivered', 'A2');
  const id = 'rulebreak-qinq-s-tag';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-dropped`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText(
    'S-VLAN 200 + C-VLAN 10（1,526 バイト）',
  );
  await expect(page.getByTestId(`${id}-without`)).toContainText('C-VLAN 10 だけ（1,522 バイト）');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('4,094');
  await expect(page.getByTestId('qq-who-view')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('qq-rule-off')).toContainText('規則なし');
  await expect(delivered).toHaveAttribute('data-delivered', 'A2,B2');
  await expect(delivered).toHaveAttribute('data-core-tags', 'C10');
  await expect(page.getByTestId('qq-mode-qinq')).toBeDisabled();
  await expect(page.getByTestId('qq-customer-A')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('qq-who-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('qq-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('qq-mode-qinq')).toBeEnabled();
  await expect(delivered).toHaveAttribute('data-delivered', 'A2');
  await expect(delivered).toHaveAttribute('data-core-tags', 'S100/C10');
});
