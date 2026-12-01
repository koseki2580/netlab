import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

test('ECMP demo hashes flows across equal-cost next hops', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/ecmp');

  await page.getByTestId(SEL.demo.ecmpSend).click();

  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await expect(traceLog).toContainText('bucket');
  await expect(traceLog).toContainText('via 10.0.12.2');
  await expect(traceLog).toContainText('via 10.0.13.2');

  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

/** REQ-449 — the challenge is reached by what the engine did: a flow sent again goes the same way. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2895: a second press sends each flow again and reaches the challenge', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ecmp');
    await expect(page.getByTestId('challenges')).toHaveCount(0);
    await page.getByTestId(SEL.demo.ecmpSend).click();
    const first = page.getByTestId('challenge-same-flow-same-path');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-same-flow-same-path-hint')).toHaveCount(0);
    await page.getByTestId('challenge-same-flow-same-path-hint-button').click();
    await expect(page.getByTestId('challenge-same-flow-same-path-hint')).toBeVisible();
    await page.getByTestId(SEL.demo.ecmpSend).click();
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-same-flow-same-path-why')).toContainText(
      '10.0.0.10:49152 → 10.0.4.10:443 UDP',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});
