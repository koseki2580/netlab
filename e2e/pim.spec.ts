import { expect, test } from './fixtures/harness';

/** REQ-401 — PIM: predict who still passes the RP, compare the trees, move the RP, RPF and SSM (TC-2057, TC-2058). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-2057: after the switch only R6 still passes the RP, and moving the RP changes the shared-tree delays', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(page.getByTestId('pim-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('pim-trees')).toHaveCount(0);
  await page.getByTestId('pim-guess-all').click();
  await page.getByTestId('pim-reveal-button').click();
  await expect(page.getByTestId('pim-reveal')).toHaveAttribute('data-right', 'false');
  const r5 = page.getByTestId('pim-row-R5');
  await expect(r5).toHaveAttribute('data-before', '9');
  await expect(r5).toHaveAttribute('data-after', '5');
  await expect(r5).toHaveAttribute('data-via-rp', 'false');
  await expect(page.getByTestId('pim-row-R6')).toHaveAttribute('data-via-rp', 'true');
  await expect(page.getByTestId('pim-links')).toHaveAttribute('data-before-links', '5');
  await expect(page.getByTestId('pim-links')).toHaveAttribute('data-after-links', '6');
  await page.getByTestId('pim-rp-R6').click();
  await expect(r5).toHaveAttribute('data-before', '13');
  await expect(page.getByTestId('pim-row-R7')).toHaveAttribute('data-before', '11');
});

test('TC-2058: the RPF check drops a copy from the wrong neighbour, and SSM needs no RP', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await page.getByTestId('pim-guess-r6').click();
  await page.getByTestId('pim-reveal-button').click();
  await expect(page.getByTestId('pim-reveal')).toHaveAttribute('data-right', 'true');
  const result = page.getByTestId('pim-rpf-result');
  await expect(result).toHaveAttribute('data-rpf', 'R4');
  await expect(result).toHaveAttribute('data-accepted', 'false');
  await page.getByTestId('pim-rpf-from-R4').click();
  await expect(result).toHaveAttribute('data-accepted', 'true');
  await page.getByTestId('pim-rpf-tree-shared').click();
  await expect(result).toHaveAttribute('data-rpf', 'R3');
  await expect(result).toHaveAttribute('data-accepted', 'false');
  await expect(page.getByTestId('pim-ssm')).toHaveAttribute('data-same', 'true');
  await expect(page.getByTestId('pim-ssm')).toHaveAttribute('data-links', '6');
});

test('TC-2979: after the reveal, an RP on R4 reaches the first challenge: R5 and R7 already get their shortest delay on the shared tree', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('pim-guess-r6').click();
  await page.getByTestId('pim-reveal-button').click();

  const first = page.getByTestId('challenge-rp-on-the-way');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-rp-on-the-way-hint')).toHaveCount(0);
  await page.getByTestId('challenge-rp-on-the-way-hint-button').click();
  await expect(page.getByTestId('challenge-rp-on-the-way-hint')).toBeVisible();

  // Near miss: an RP on R6 is on the way to R6 only.
  await page.getByTestId('pim-rp-R6').click();
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '13');
  await expect(first).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('pim-rp-R4').click();
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '5');
  await expect(page.getByTestId('pim-row-R7')).toHaveAttribute('data-before', '6');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-rp-on-the-way-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-3004: with the RPF check off, R5 and R7 take every packet twice at the switch, and restoring brings the learner’s RP back', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/pim');
  await page.getByTestId('pim-guess-r6').click();
  await page.getByTestId('pim-reveal-button').click();
  // The learner's own setting, which comes back after the rule is restored.
  await page.getByTestId('pim-rp-R4').click();
  const id = 'rulebreak-pim-rpf-check';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-nothing`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('3 回');
  await expect(page.getByTestId(`${id}-without`)).toContainText('5 回届きます。R5 と R7');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('2 つ取り除く');
  // The view the rule changes: the trees, labelled, with the copies each receiver takes.
  await expect(page.getByTestId('pim-trees')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('pim-rule-off')).toContainText('規則なし');
  await expect(page.getByTestId('pim-rule-off')).toContainText('5 回');
  await expect(page.getByTestId('pim-row-R5-copies')).toHaveAttribute('data-copies', '2');
  await expect(page.getByTestId('pim-row-R6-copies')).toHaveAttribute('data-copies', '1');
  await expect(page.getByTestId('pim-row-R7-copies')).toHaveAttribute('data-copies', '2');
  await expect(page.getByTestId('pim-rp-R3')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pim-rp-R4')).toBeDisabled();
  await expect(page.getByTestId('pim-rp-R6')).toBeDisabled();
  await page.getByTestId(`${id}-show`).click();
  await expect(page.getByTestId('pim-trees')).toBeInViewport();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('pim-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('pim-row-R5-copies')).toHaveCount(0);
  await expect(page.getByTestId('pim-rp-R4')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pim-row-R5')).toHaveAttribute('data-before', '5');
});
