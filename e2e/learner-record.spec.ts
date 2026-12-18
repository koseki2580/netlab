import { version } from '../package.json';
import { exerciseById } from '../demo/packet-lab/templates';
import type { ReadExercise } from '../demo/packet-lab/model';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * TC-3781, TC-3785, TC-3791 — the learner's language, record and progress on
 * the main path (learner walk 5): the gallery in Japanese, placement across a
 * reload, and a packet exercise answered in part, then skipped.
 */
const X = SEL.exercises;

for (const preset of ['desktop', 'phone'] as const) {
  test.describe(`the gallery in Japanese (${preset})`, () => {
    test.use({ appLocale: 'ja', viewportPreset: preset });

    test('TC-3781: track headers, rows and the audience choice read in Japanese', async ({
      page,
    }) => {
      if (preset === 'desktop') await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto('/#/');
      const routing = page.locator('[data-category-landing="routing"]');
      await routing.scrollIntoViewIfNeeded();
      await expect(routing).toContainText('完了');
      await expect(routing).toContainText(/合計 約\d+分/);
      await expect(routing).toContainText(/約\d+分/);
      const text = await routing.innerText();
      for (const english of ['track', 'complete', 'total', 'sandbox-ready', 'current', 'next']) {
        expect(text, english).not.toMatch(new RegExp(`\\b${english}\\b`, 'i'));
      }
      expect(text).not.toMatch(/\d+m\b/);
      await expect(page.getByTestId('audience-pill')).toContainText('学習者');
      await expect(page.getByTestId('audience-pill')).toContainText('プロ');
      if (preset === 'desktop') {
        await expect(page.getByTestId('gallery-sidebar')).toContainText(`v${version}`);
      }
    });
  });
}

test.describe('on a phone, in Japanese', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('TC-3785: placement goes on from the same exercise after a reload', async ({ page }) => {
    await page.goto('/#/exercises/placement');
    await page.getByTestId(X.placementAnswer('no')).tap();
    await page.getByTestId(X.skip).click();
    await expect(page.getByTestId(X.placementProgress)).toContainText('2 問目');
    const second = await page.getByTestId(X.panel).getAttribute('data-exercise-id');
    await page.reload();
    await expect(page.getByTestId(X.placementProgress)).toContainText('2 問目');
    await expect(page.getByTestId(X.panel)).toHaveAttribute('data-exercise-id', second ?? '');
    await expect(page.getByTestId(X.placementQuestion)).toHaveCount(0);
  });

  test('TC-3791: a question set answered in part is not judged, and the exercise can be skipped', async ({
    page,
  }) => {
    const id = 'p2-traceroute~0';
    const exercise = exerciseById(id) as ReadExercise;
    const [first, second] = exercise.questions;
    const right = first!.candidates.find((candidate) => candidate.why === 'right')!;
    await page.goto(`/#/exercises/packet/do/${id}`);
    await page.getByTestId(`packet-pick-${first!.id}-option-${String(right.value)}`).tap();
    await page.getByTestId('packet-check').tap();
    await expect(page.getByTestId('packet-refused')).toHaveAttribute('data-reason', 'unfinished');
    await expect(page.getByTestId('packet-refused')).toContainText('数えていません');
    await expect(page.getByTestId(`packet-pick-${second!.id}-missing`)).toBeVisible();
    await expect(page.getByTestId('packet-result')).toHaveCount(0);

    const skip = page.getByTestId('packet-skip');
    await expect(skip).toHaveText('とばす（「解けなかった」と数えます）');
    expect((await skip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await skip.tap();
    await expect(page.getByTestId('packet-exercise')).not.toHaveAttribute('data-exercise-id', id);
  });
});
