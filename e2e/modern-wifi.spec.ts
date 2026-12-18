import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/** REQ-395, REQ-728 — modern Wi-Fi: predict OFDMA vs rate, send, then channels after a guess (TC-1996, TC-3732). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

/** Guess, send, and wait for the verdict of one predict-and-send card. */
async function ask(page: Page, prefix: string, question: string, option: string) {
  await page.getByTestId(`${prefix}-guess-${question}-${option}`).click();
  await page.getByTestId(`${prefix}-send`).click();
  const verdict = page.getByTestId(`${prefix}-verdict`);
  await expect(verdict).toBeVisible();
  return verdict;
}

test('TC-3732: no airtime number before the bars have grown; Japan’s channel table waits for its guess', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/modern-wifi');
  await expect(page.getByTestId('wifi-airtime')).toHaveCount(0);
  await page.getByTestId('wifi-guess-faster-ofdma').click();
  await page.getByTestId('wifi-send').click();
  const single = page.getByTestId('wifi-airtime-single');
  if ((await page.getByTestId('wifi-airtime').getAttribute('data-moving')) === 'true') {
    await expect(page.getByTestId('wifi-verdict')).toHaveCount(0);
    expect(await single.getAttribute('data-us')).toBe('');
  }
  await expect(page.getByTestId('wifi-verdict')).toHaveAttribute('data-right', 'true');
  await expect(single).toHaveAttribute('data-us', '6480');

  await expect(page.getByTestId('wifi-ch-6-80')).toHaveCount(0);
  await page.getByTestId('wifi-region-jp').click();
  const jp = await ask(page, 'wifi-ch', 'six', 'double');
  await expect(jp).toHaveAttribute('data-right', 'false');
  await expect(jp).toContainText('6 GHz は 6、5 GHz は 5');
  await expect(page.getByTestId('wifi-ch-6-80')).toHaveAttribute('data-count', '6');
  await page.getByTestId('wifi-region-us').click();
  await expect(page.getByTestId('wifi-ch-6-80')).toHaveCount(0);
  await expect(await ask(page, 'wifi-ch', 'six', 'double')).toHaveAttribute('data-right', 'true');
  await expect(page.getByTestId('wifi-ch-6-80')).toHaveAttribute('data-count', '14');
});

test('TC-1996: OFDMA needs 4 transmissions and 1346 µs for 30 phones, 6 GHz channels differ by country, SAE guessing is online', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/modern-wifi');
  await expect(page.getByTestId('wifi-send')).toBeDisabled();
  await expect(page.getByTestId('wifi-airtime')).toHaveCount(0);
  await expect(await ask(page, 'wifi', 'faster', 'faster')).toHaveAttribute('data-right', 'false');

  const single = page.getByTestId('wifi-airtime-single');
  await expect(single).toHaveAttribute('data-us', '6480');
  await expect(single).toHaveAttribute('data-tx', '30');
  await expect(page.getByTestId('wifi-airtime-faster')).toHaveAttribute('data-us', '6240');
  const ofdma = page.getByTestId('wifi-airtime-ofdma');
  await expect(ofdma).toHaveAttribute('data-us', '1346');
  await expect(ofdma).toHaveAttribute('data-tx', '4');
  await page.getByTestId('wifi-clients').fill('9');
  await ask(page, 'wifi', 'faster', 'ofdma');
  await expect(ofdma).toHaveAttribute('data-tx', '1');
  await expect(ofdma).toHaveAttribute('data-us', '356');

  await ask(page, 'wifi-ch', 'six', 'double');
  await expect(page.getByTestId('wifi-ch-2.4-20')).toHaveAttribute('data-count', '3');
  await expect(page.getByTestId('wifi-ch-5-20')).toHaveAttribute('data-dfs', '16');
  await expect(page.getByTestId('wifi-ch-6-320')).toHaveAttribute('data-count', '3');
  await page.getByTestId('wifi-region-jp').click();
  await ask(page, 'wifi-ch', 'six', 'same');
  await expect(page.getByTestId('wifi-ch-6-320')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('wifi-ch-6-20')).toHaveAttribute('data-count', '24');

  await expect(page.getByTestId('wifi-crack-offline')).toHaveAttribute('data-seconds', '0.01');
  await expect(page.getByTestId('wifi-crack-online')).toHaveAttribute('data-seconds', '10000');
  await page.getByTestId('wifi-words-100000000').click();
  await expect(page.getByTestId('wifi-crack-offline')).toHaveAttribute('data-seconds', '100');
});

test('TC-2985: after the reveal, an estimate first, then 28 phones reach the fewest that need a 4th OFDMA transmission and 27 do not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/modern-wifi');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await ask(page, 'wifi', 'faster', 'faster');
  const first = page.getByTestId('challenge-fourth-transmission');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-fourth-transmission-hint')).toHaveCount(0);
  await page.getByTestId('challenge-fourth-transmission-hint-button').click();
  await expect(page.getByTestId('challenge-fourth-transmission-hint')).toBeVisible();
  await page.getByTestId('challenge-fourth-transmission-estimate-input').fill('27');
  await page.getByTestId('challenge-fourth-transmission-estimate-set').click();
  const ofdma = page.getByTestId('wifi-airtime-ofdma');
  await page.getByTestId('wifi-clients').fill('27');
  await ask(page, 'wifi', 'faster', 'ofdma');
  await expect(ofdma).toHaveAttribute('data-tx', '3');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('wifi-clients').fill('28');
  await ask(page, 'wifi', 'faster', 'ofdma');
  await expect(ofdma).toHaveAttribute('data-tx', '4');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-fourth-transmission-why')).toBeVisible();
  await expect(page.getByTestId('challenge-fourth-transmission-estimate-result')).toHaveAttribute(
    'data-close',
    'false',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3015: with no per-transmission cost, the classroom takes 480, 240 and 546 µs, the sliders are locked, and restoring the cost returns the learner’s phones and packet size', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/modern-wifi');
  await ask(page, 'wifi', 'faster', 'ofdma');
  // The learner's own setting before the rule is broken.
  await page.getByTestId('wifi-clients').fill('10');
  await page.getByTestId('wifi-bytes').fill('1000');
  const id = 'rulebreak-modern-wifi-per-transmission-cost';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-ofdma`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  const view = page.getByTestId('wifi-airtime');
  await expect(view).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('wifi-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('wifi-airtime-single')).toHaveAttribute('data-us', '480');
  await expect(page.getByTestId('wifi-airtime-faster')).toHaveAttribute('data-us', '240');
  await expect(page.getByTestId('wifi-airtime-ofdma')).toHaveAttribute('data-us', '546');
  await expect(page.getByTestId('wifi-clients')).toBeDisabled();
  await expect(page.getByTestId('wifi-bytes')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(view).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('wifi-rule-off')).toHaveCount(0);
  await expect(view).toHaveAttribute('data-broken', 'false');
  await expect(page.getByTestId('wifi-clients')).toBeEnabled();
  await expect(page.getByTestId('wifi-clients')).toHaveValue('10');
  await expect(page.getByTestId('wifi-bytes')).toHaveValue('1000');
});
