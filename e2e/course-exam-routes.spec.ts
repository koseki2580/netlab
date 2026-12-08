import { expect, test } from './fixtures/harness';

/** REQ-536 — a test's address names its stage: /course/exam/<n> is the stage n test (TC-3305). */
test.use({ appLocale: 'en', viewportPreset: 'desktop' });

test('TC-3305: /course/exam/<n> opens the stage n test, and the list of tests links by stage', async ({
  page,
  demoPage,
}) => {
  const path = page.getByTestId('exam-path');

  await demoPage.goto('/course/exam/4');
  await expect(path).toContainText('Stage 4 test');
  await expect(path).not.toContainText('Stage 6');

  await demoPage.goto('/course/exam/1');
  await expect(path).toContainText('Stage 1 test');

  await demoPage.goto('/course/exam/6/2');
  await expect(path).toContainText('Stage 6 test 2');

  // The bare address keeps opening the original final test.
  await demoPage.goto('/course/exam');
  await expect(path).toContainText('Stage 4 test');

  // Internal level 4 is the second stage 6 test; level 2 is the stage 5 test.
  await expect(page.getByTestId('exam-level-4')).toHaveText('Stage 6 test 2');
  await expect(page.getByTestId('exam-level-4')).toHaveAttribute('href', '#/course/exam/6/2');
  await expect(page.getByTestId('exam-level-2')).toHaveText('Stage 5 test');
  await page.getByTestId('exam-level-2').click();
  await expect(page).toHaveURL(/#\/course\/exam\/5$/);
  await expect(path).toContainText('Stage 5 test');
});
