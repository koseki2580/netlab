import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3498 — one word per thing (REQ-624): the learning path and its tests say
 * ステージ, the hands-on exercises alone say レベル, and the exercises hub
 * offers no level that has no exercises.
 */
const P = SEL.learningPath;
const X = SEL.exercises;

test.use({ appLocale: 'ja' });

test('TC-3498: the path and its tests say ステージ, never Level', async ({ page }) => {
  await page.goto('/#/path');
  await expect(page.getByTestId(P.page)).toBeVisible();
  await expect(page.getByTestId(P.stageTitle(2))).toHaveText('ステージ 2・LAN');
  await expect(page.getByTestId(P.page)).not.toContainText('Level');
  // The exercises a stage asks for keep their own word.
  await expect(page.getByTestId(P.page)).toContainText('実習問題 レベル 1');
  await page.screenshot({ path: test.info().outputPath('path-ja.png') });

  await page.goto('/#/course/exam/2');
  await expect(page.getByTestId(P.examLevel(6))).toHaveText('ステージ 2 のテスト');
  await expect(page.getByTestId(P.examLevel(4))).toHaveText('ステージ 6 のテスト 2');
});

test('TC-3498: the exercises hub offers no level without exercises', async ({ page }) => {
  await page.goto('/#/exercises');
  await expect(page.getByTestId(X.level(1))).toBeVisible();
  await expect(page.getByTestId(X.level(4))).toHaveCount(0);
  await expect(page.getByTestId(X.empty(4))).toHaveCount(0);
  await expect(page.getByTestId('exercises-path-link')).toContainText('7 つのステージ');
});
