import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

test('DSCP demo records shaper annotations', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/dscp');

  await page.getByTestId(SEL.demo.dscpSend).click();

  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await expect(traceLog).toContainText('shaper:classified be dscp 0');
  await expect(traceLog).toContainText('shaper:classified ef dscp 46');
  await expect(traceLog).toContainText('dequeued ef');

  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test('TC-2989: after a send, one packet marked 34 lands in best effort (not EF), then one marked 46 reaches the EF queue', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/dscp');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId(SEL.demo.dscpSend).click();
  const first = page.getByTestId('challenge-ef-queue');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-ef-queue-hint')).toHaveCount(0);
  await page.getByTestId('challenge-ef-queue-hint-button').click();
  await expect(page.getByTestId('challenge-ef-queue-hint')).toBeVisible();
  await page.getByTestId('dscp-send-marked-34').click();
  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await expect(traceLog).toContainText('be dscp 34');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-marked-but-be')).toHaveAttribute('data-reached', 'true');
  await page.getByTestId('dscp-send-marked-46').click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-ef-queue-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
