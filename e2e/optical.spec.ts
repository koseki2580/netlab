import { expect, test } from './fixtures/harness';

/** REQ-437 — optical link budget and the DWDM grid (TC-2485, TC-2486). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2485: 30 km at 1310 nm comes up with only 2 dB of margin, 1550 nm leaves 5 dB, and 40 km goes down', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/optical');
  await expect(page.getByTestId('op-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('op-budget')).toHaveCount(0);
  await page.getByTestId('op-guess-down').click();
  await page.getByTestId('op-reveal-button').click();
  await expect(page.getByTestId('op-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('op-reveal')).toHaveAttribute('data-margin', '2');
  await expect(page.getByTestId('op-reveal')).toHaveAttribute('data-rx', '-12');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-verdict', 'thin');
  await page.getByTestId('op-fibre-smf-1550').click();
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-margin', '5');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-verdict', 'comfortable');
  await page.getByTestId('op-fibre-smf-1310').click();
  await page.getByTestId('op-km').fill('40');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-margin', '-1.7');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-limit', 'loss');
  await page.getByTestId('op-fibre-mmf-850').click();
  await page.getByTestId('op-km').fill('0.5');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-limit', 'reach');
});

test('TC-2486: 44 channels fit the C-band on the 100 GHz grid, 87 on the 50 GHz grid', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/optical');
  await expect(page.getByTestId('op-dwdm-reveal-button')).toBeDisabled();
  await page.getByTestId('op-dwdm-guess-about-400').click();
  await page.getByTestId('op-dwdm-reveal-button').click();
  await expect(page.getByTestId('op-dwdm-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('op-dwdm-reveal')).toHaveAttribute('data-count', '44');
  await expect(page.getByTestId('op-grid')).toHaveAttribute('data-count', '44');
  await page.getByTestId('op-spacing-50').click();
  await expect(page.getByTestId('op-grid')).toHaveAttribute('data-count', '87');
});

test('TC-2631, TC-2819: after the reveal, 4 connectors at 30 km keep 3 dB only on 1550 nm, which reaches the first challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/optical');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('op-guess-thin').click();
  await page.getByTestId('op-reveal-button').click();
  const first = page.getByTestId('challenge-fibre-only');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-fibre-only-hint')).toHaveCount(0);
  await page.getByTestId('challenge-fibre-only-hint-button').click();
  await expect(page.getByTestId('challenge-fibre-only-hint')).toBeVisible();
  await page.getByTestId('op-fibre-smf-1550').click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('op-connectors').fill('4');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-margin', '4');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-fibre-only-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  await expect(page.getByTestId('challenge-longest-comfortable-estimate-question')).toHaveText(
    'まず予想：1310 nm・コネクタ 2 個で、3 dB の余裕を残せる最長のリンクは何 km？（0.1 km 単位）',
  );
});

test('TC-2691: the length stepper moves the link by 0.1 km and the budget follows', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/optical');
  await page.getByTestId('op-guess-thin').click();
  await page.getByTestId('op-reveal-button').click();
  await page.getByTestId('op-km-down').click();
  await expect(page.getByTestId('op-km')).toHaveValue('29.9');
  await page.getByTestId('op-km-up').click();
  await page.getByTestId('op-km-up').click();
  await expect(page.getByTestId('op-km')).toHaveValue('30.1');
  await expect(page.getByTestId('op-result')).toHaveAttribute('data-margin', '1.86');
});

test('TC-2854: with the optic’s range rule off, 1 km of OM3 is planned up with 5 dB of margin; the controls lock and restoring returns the learner’s link', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/optical');
  await page.getByTestId('op-guess-thin').click();
  await page.getByTestId('op-reveal-button').click();
  await page.getByTestId('op-connectors').fill('4');
  const result = page.getByTestId('op-result');
  await expect(result).toHaveAttribute('data-margin', '1');
  const id = 'rulebreak-optical-reach';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-down-loss`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('300 m の 3.3 倍');
  await expect(page.getByTestId(`${id}-without`)).toContainText('余裕 5.0 dB で上がる');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('2.6 km');
  await expect(page.getByTestId('op-budget-view')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('op-rule-off')).toContainText('規則なし');
  await expect(result).toHaveAttribute('data-verdict', 'comfortable');
  await expect(result).toHaveAttribute('data-limit', 'none');
  await expect(result).toHaveAttribute('data-margin', '5');
  await expect(page.getByTestId('op-km')).toBeDisabled();
  await expect(page.getByTestId('op-connectors')).toBeDisabled();
  await expect(page.getByTestId('op-fibre-smf-1310')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('op-budget-view')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('op-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('op-km')).toBeEnabled();
  await expect(page.getByTestId('op-connectors')).toHaveValue('4');
  await expect(result).toHaveAttribute('data-margin', '1');
  await expect(result).toHaveAttribute('data-verdict', 'thin');
});
