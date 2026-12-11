import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { COURSE_STEPS } from '../demo/course/courseSteps';
import { SEL } from './selectors';

/**
 * Steps 4 and 6 of the course: where the packet is decided is where the text
 * says, and the routing table's rows are something to predict (REQ-460, REQ-461).
 */

const STEP_4 = COURSE_STEPS.findIndex((step) => step.id === 'another-network');
const STEP_6 = COURSE_STEPS.findIndex((step) => step.id === 'how-it-decides');

async function openStep(page: Page, index: number) {
  await page.addInitScript((at) => {
    window.localStorage.setItem('netlab-course-step', String(at));
  }, index);
}

for (const [locale, viewport, words, caption] of [
  [
    'en',
    'desktop',
    '192.168.1.11 is not on my network (10.0.0), and nothing here leads out of it: not sent',
    'It stopped at PC-A.',
  ],
  [
    'ja',
    'phone',
    '192.168.1.11 は自分のネットワーク（10.0.0）の外で、外へ出る道もないので送りません',
    'PC-A で止まりました。',
  ],
] as const) {
  test.describe(`step 4 in ${locale} on ${viewport}`, () => {
    test.use({ appLocale: locale, viewportPreset: viewport });

    /** TC-3162 — the packet stays at PC-A, which says why it sends nothing. */
    test('TC-3162: the packet stays at PC-A, which says why', async ({ page, demoPage }) => {
      await openStep(page, STEP_4);
      await demoPage.goto('/course');
      // Step 4 asks where the packet stops before it is sent (REQ-586).
      await page.getByTestId(SEL.course.predict('pc-a')).click();
      await page.getByTestId(SEL.course.send).click();
      await expect(page.getByTestId(SEL.course.outcome)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('canvas-packet')).toHaveAttribute('data-at', 'pc-a');
      const bubble = page.getByTestId('canvas-hop-bubble');
      await expect(bubble).toHaveText(words);
      await expect(bubble).toHaveAttribute('data-at', 'pc-a');
      // PC-A is the leftmost device: what it says is not cut off at the diagram's edge.
      const box = await bubble.boundingBox();
      const diagram = await page.getByTestId('course-diagram').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(diagram!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(diagram!.x + diagram!.width);
      await expect(page.getByTestId('course-caption')).toHaveText(caption);
      await page.screenshot({ path: `test-results/course-step4-${locale}-${viewport}.png` });
    });
  });
}

test.describe('step 6', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  /**
   * TC-3164 — the learner predicts a row before each send; the two ways light
   * two different rows, and the panel says whether the prediction held.
   */
  test('TC-3164: predict the row, then see it light, both ways', async ({ page, demoPage }) => {
    test.setTimeout(120_000);
    await openStep(page, STEP_6);
    await demoPage.goto('/course');
    const send = page.getByTestId(SEL.course.send);
    const guess = (destination: string) => page.getByTestId(SEL.course.guess(destination));
    const way = (from: string, to: string) => page.getByTestId(SEL.course.way(from, to));
    const lit = page.locator('[data-testid="course-route-row"][data-used="true"]');
    const verdict = page.getByTestId(SEL.course.verdict);

    await expect(send).toBeDisabled();
    await expect(send).toHaveText('Predict first');
    await expect(way('pc-a', 'pc-d')).toHaveAttribute('aria-checked', 'true');
    await guess('192.168.1.0/24').click();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(lit).toContainText('192.168.1.0/24', { timeout: 30_000 });
    await expect(verdict).toHaveText('As you predicted.');
    await page.screenshot({ path: 'test-results/course-step6-first.png' });

    await way('pc-d', 'pc-a').click();
    await expect(lit).toHaveCount(0);
    await expect(verdict).toHaveCount(0);
    await expect(send).toBeDisabled();
    await expect(send).toHaveText('Predict first');
    await expect(guess('192.168.1.0/24')).toHaveAttribute('aria-checked', 'false');
    await expect(guess('10.0.0.0/24')).toHaveAttribute('aria-checked', 'false');

    await guess('192.168.1.0/24').click();
    await send.click();
    await expect(lit).toContainText('10.0.0.0/24', { timeout: 30_000 });
    await expect(verdict).toHaveText('Not what you predicted.');
    await expect(guess('10.0.0.0/24')).toHaveText('✓ 10.0.0.0/24');
    await expect(guess('192.168.1.0/24')).toHaveText('✗ 192.168.1.0/24');
    await expect(page.getByTestId('course-caption')).toHaveText('It arrived at PC-A.');
    await page.screenshot({ path: 'test-results/course-step6-second.png' });
  });
});
