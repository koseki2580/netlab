import type { Page } from '@playwright/test';
import { COURSE_STEPS, courseProgressId } from '../demo/course/courseSteps';
import { drawQuestions } from '../demo/course/examDraw';
import { examLevel } from '../demo/course/examLevels';
import { getDeck } from '../src/learning/concept-check';
import { catalog as l2Ja } from '../src/i18n/locales/ja/concept/concept-ja-l2';
import { expect, test } from './fixtures/harness';

/**
 * TC-3607, TC-3609, TC-3611, TC-3612 — the main path as a learner walks it: the
 * page says what to press next, a press that cannot be judged is not judged,
 * and nothing is mastered by repeating it within the minute.
 */
const LEARNER = 'learner-main-path';

/** The exercises keep the diagram moving after a Check: read it once it rests. */
async function noSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

test.describe('on a computer, in English', () => {
  test.use({ viewportPreset: 'desktop', appLocale: 'en' });

  test('TC-3607: a question left out is named, not marked; a pass leads to the next stage', async ({
    page,
  }) => {
    await page.addInitScript(
      ({ learner, ids }) => {
        const key = `netlab-progress:v1:${learner}`;
        if (window.localStorage.getItem(key)) return;
        const now = new Date().toISOString();
        window.localStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 1,
            learnerId: learner,
            completions: ids.map((id) => ({ kind: 'tutorial', id, completedAt: now })),
            updatedAt: now,
          }),
        );
      },
      { learner: LEARNER, ids: COURSE_STEPS.map((step) => courseProgressId(step.id)) },
    );
    await page.goto(`/#/course/exam/1?learnerId=${LEARNER}&examSeed=3`);
    await page.getByTestId('exam-start').click();
    const answers = drawQuestions(examLevel(5)!, 3).map((question) => question.answer + 1);
    for (const [index, answer] of answers.entries()) {
      if (index === 2 || index === 6) continue;
      await page.getByTestId(`exam-option-${index + 1}-${answer}`).check();
    }
    await page.getByTestId('exam-submit').click();
    await expect(page.getByTestId('exam-unanswered')).toContainText('no answer: 3, 7');
    await expect(page.getByTestId('exam-score')).toHaveCount(0);

    await page.getByTestId('exam-unanswered-go').click();
    await expect(page.getByTestId('exam-question-3')).toBeFocused();
    await page.getByTestId(`exam-option-3-${answers[2]}`).check();
    await page.getByTestId(`exam-option-7-${answers[6]}`).check();
    await expect(page.getByTestId('exam-unanswered')).toHaveCount(0);
    await page.getByTestId('exam-submit').click();
    await expect(page.getByTestId('exam-score')).toHaveAttribute('data-passed', 'yes');

    // Stage 1 has no exercises of its own, and the next thing is stage 2's first.
    await expect(page.getByTestId('exam-to-exercises')).toHaveCount(0);
    const next = page.getByTestId('exam-next');
    await expect(next).toContainText('Exercises, level 1');
    await next.click();
    await expect(page.getByTestId('exercises-level-1')).toBeVisible();
  });
});

test.describe('on a phone, in Japanese', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3609: packet level 4 is one press from the record, and from an empty level 4', async ({
    page,
  }) => {
    await page.goto('/#/exercises/report');
    const link = page.getByTestId('report-packet-link-4');
    await expect(link).toBeVisible();
    await expect(page.getByTestId('report-level-4')).toHaveCount(0);
    for (const entry of await page.getByTestId(/^report-(level|packet)-link-/).all()) {
      expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await noSidewaysScroll(page);
    await link.click();
    await expect(page.getByTestId('packet-level-page')).toHaveAttribute('data-level', '4');

    await page.goto('/#/exercises/level/4');
    await expect(page.getByTestId('exercises-level-none')).toContainText('まだありません');
    await noSidewaysScroll(page);
    await page.getByTestId('exercises-none-packet').click();
    await expect(page.getByTestId('packet-level-page')).toHaveAttribute('data-level', '4');
  });

  test('TC-3611: five right rounds in a row master nothing, and the page says when to come back', async ({
    page,
  }) => {
    const right = new Set(
      getDeck('arp')!.questions.map(
        (question) => l2Ja[question.options.find((option) => option.correct)!.key],
      ),
    );
    await page.goto('/#/learning/protocols');
    for (let round = 0; round < 5; round += 1) {
      await page.getByTestId('concept-check-deck-arp').click();
      for (const _question of getDeck('arp')!.questions) {
        const options = page.getByTestId(/^concept-check-option-/);
        const texts = await options.locator('span:last-child').allTextContents();
        await options.nth(texts.findIndex((text) => right.has(text))).click();
        await page.getByTestId('concept-check-next').click();
      }
      await expect(page.getByTestId('concept-check-score')).toContainText('5 / 5');
      await expect(page.getByTestId('concept-check-next-review')).toContainText('次の復習は、約');
      await page.getByTestId('concept-check-back').click();
    }
    await expect(page.getByTestId('concept-check-mastery')).toContainText(/^0 \//);
    await noSidewaysScroll(page);
  });

  test('TC-3612: an unfinished address is not judged, and the answer comes with its run', async ({
    page,
  }) => {
    await page.goto('/#/exercises/packet/do/p1-send-to~0');
    await page.getByTestId('packet-field-dstIp').fill('10.20.0');
    await page.getByTestId('packet-check').click();
    await expect(page.getByTestId('packet-field-dstIp-draft')).toContainText('4 つの数字');
    await expect(page.getByTestId('packet-result')).toHaveCount(0);

    await page.getByTestId('packet-reveal').click();
    await expect(page.getByTestId('packet-field-dstIp')).toHaveValue('10.20.0');
    await page.getByTestId('packet-reveal-yes').click();
    await expect(page.getByTestId('packet-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('packet-hop').first()).toBeVisible();
    await expect(page.getByTestId('packet-hint-3')).toBeVisible();
    await expect(page.getByTestId('packet-next')).toBeVisible();
    await noSidewaysScroll(page);
  });
});
