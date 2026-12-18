import { expect, test } from './fixtures/harness';

/** REQ-392 — IS-IS: predict R1's path to R5's LAN, see adjacencies and ATT, change levels (TC-1969). */
test.use({ appLocale: 'ja', viewportPreset: 'desktop' });

test('TC-1969: two L1 routers in different areas form no adjacency, R1 defaults to R2, and L1/L2 on both ends opens the direct link', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/isis');
  await expect(page.getByTestId('isis-reveal-button')).toBeDisabled();
  await expect(page.getByTestId('isis-adjacencies')).toHaveCount(0);
  await page.getByTestId('isis-guess-direct').click();
  await page.getByTestId('isis-reveal-button').click();
  await expect(page.getByTestId('isis-reveal')).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId('isis-adj-R1-R5')).toHaveAttribute('data-adj', 'none');
  await expect(page.getByTestId('isis-adj-R2-R4')).toHaveAttribute('data-adj', 'L2');
  await expect(page.getByTestId('isis-route-default')).toHaveAttribute('data-next-hop', 'R2');
  await expect(page.getByTestId('isis-route-default')).toHaveAttribute('data-metric', '10');
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-hops', 'R1 R2 R4 R5');
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-metric', '30');
  await page.getByTestId('isis-level-R1-L1L2').click();
  await page.getByTestId('isis-level-R5-L1L2').click();
  await expect(page.getByTestId('isis-adj-R1-R5')).toHaveAttribute('data-adj', 'L2');
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-hops', 'R1 R5');
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-metric', '10');
  await expect(page.getByTestId('isis-route-default')).toHaveCount(0);
});

test('TC-2963: after the reveal, L2 on both R1 and R5 reaches the direct-link challenge and R5 alone does not', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/isis');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId('isis-guess-via-r2').click();
  await page.getByTestId('isis-reveal-button').click();
  const first = page.getByTestId('challenge-direct-link');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-direct-link-hint')).toHaveCount(0);
  await page.getByTestId('challenge-direct-link-hint-button').click();
  await expect(page.getByTestId('challenge-direct-link-hint')).toBeVisible();
  await page.getByTestId('isis-level-R5-L2').click();
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-hops', 'R1 R2 R4 R5');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId('isis-level-R1-L2').click();
  await expect(page.getByTestId('isis-trace')).toHaveAttribute('data-hops', 'R1 R5');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-direct-link-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});

test('TC-2995: without the attached bit R1 has no default route and its packet stops at R1; restoring brings back the learner’s levels', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/isis');
  await page.getByTestId('isis-guess-direct').click();
  await page.getByTestId('isis-reveal-button').click();
  // The learner's own levels, which come back after the rule is restored.
  await page.getByTestId('isis-level-R1-L1L2').click();
  const id = 'rulebreak-isis-attached-bit';
  await expect(page.getByTestId(`${id}-toggle`)).toBeDisabled();
  await page.getByTestId(`${id}-guess-direct`).click();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId(`${id}-result`)).toHaveAttribute('data-right', 'false');
  await expect(page.getByTestId(`${id}-with`)).toContainText('メトリック 30');
  await expect(page.getByTestId(`${id}-without`)).toContainText('経路 3 本');
  await expect(page.getByTestId(`${id}-protects`)).toContainText('2 つ増えます');
  // The view the rule changes: R1 and R5 back at Level 1, no default route, labelled.
  await expect(page.getByTestId('isis-levels')).toHaveAttribute('data-broken', 'true');
  await expect(page.getByTestId('isis-rule-off')).toContainText('規則なし');
  const trace = page.getByTestId('isis-trace');
  await expect(trace).toHaveAttribute('data-reached', 'false');
  await expect(trace).toHaveAttribute('data-hops', 'R1');
  await expect(page.getByTestId('isis-route-default')).toHaveCount(0);
  await expect(page.getByTestId('isis-level-R1-L1')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('isis-level-R1-L1L2')).toBeDisabled();
  await expect(page.getByTestId('isis-level-R5-L2')).toBeDisabled();
  await page.getByTestId(`${id}-toggle`).click();
  await expect(page.getByTestId('isis-rule-off')).toHaveCount(0);
  await expect(page.getByTestId('isis-level-R1-L1L2')).toHaveAttribute('aria-selected', 'true');
  await expect(trace).toHaveAttribute('data-reached', 'true');
});

test('TC-3744: no router’s level label overlaps a link’s metric box, before and after the reveal', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/isis');
  const overlaps = async () => {
    const labels = await page.locator('[data-testid^="isis-level-label-"]').all();
    const boxes = await page.locator('[data-testid^="isis-metric-"]').all();
    const hits: string[] = [];
    for (const label of labels) {
      const a = (await label.boundingBox())!;
      for (const box of boxes) {
        const b = (await box.boundingBox())!;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        if (!apart)
          hits.push(
            `${await label.getAttribute('data-testid')} × ${await box.getAttribute('data-testid')}`,
          );
      }
    }
    return hits;
  };
  await expect(page.locator('[data-testid^="isis-level-label-"]')).toHaveCount(5);
  expect(await overlaps()).toEqual([]);
  await page.getByTestId('isis-guess-via-r2').click();
  await page.getByTestId('isis-reveal-button').click();
  await page.getByTestId('isis-level-R1-L1L2').click();
  await page.getByTestId('isis-level-R5-L1L2').click();
  expect(await overlaps()).toEqual([]);
});
