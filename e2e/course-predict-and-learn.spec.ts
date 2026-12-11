import type { Page } from '@playwright/test';
import { expect, test, VIEWPORTS } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * The getting-started course after the second learner review: it speaks the
 * browser's language and can be switched (REQ-585), steps 3 and 4 ask before
 * they show (REQ-586), step 3 draws what its switch learns (REQ-587) and says
 * what a second send changed (REQ-588), and a phone keeps bubbles and
 * addresses readable (REQ-589).
 */

/** Opens the course at step `at` (counted from 0). */
async function openStep(page: Page, open: () => Promise<void>, at: number) {
  await page.addInitScript((step) => {
    try {
      window.localStorage.setItem('netlab-course-step', String(step));
    } catch {
      /* the course then starts at step 1, which the assertions below catch */
    }
  }, at);
  await open();
  await expect(page.getByTestId(SEL.course.progress)).toContainText(String(at + 1));
}

test.describe('in a Japanese browser with nothing stored', () => {
  test.use({ locale: 'ja-JP' });

  /** TC-3400 — the browser's language first, then the learner's choice, kept. */
  test('TC-3400: opens in Japanese, switches to English and keeps it', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await openStep(page, () => demoPage.goto('/course'), 0);
    await expect(page.getByTestId(SEL.course.title)).toHaveText('2台をつなぐ');
    await expect(page.getByTestId(SEL.course.locale('ja'))).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId(SEL.course.locale('en')).click();
    await expect(page.getByTestId(SEL.course.title)).toHaveText('Two machines on a wire');
    await expect(page.getByTestId(SEL.shell.back)).toHaveText('← All lessons');
    expect(await page.evaluate(() => window.localStorage.getItem('netlab-locale'))).toBe('en');

    await page.reload();
    await expect(page.getByTestId(SEL.course.title)).toHaveText('Two machines on a wire');
  });
});

test.describe('the prediction before steps 3 and 4', () => {
  test.use({ viewport: VIEWPORTS.desktop });

  for (const locale of ['en', 'ja'] as const) {
    test.describe(locale, () => {
      test.use({ appLocale: locale });

      /** TC-3402 — step 4 asks where the packet stops, and judges the pick by the run. */
      test(`TC-3402: step 4 asks before it shows, and marks a wrong pick (${locale})`, async ({
        page,
        demoPage,
      }) => {
        await openStep(page, () => demoPage.goto('/course'), 3);
        const panel = page.getByTestId(SEL.course.panel);
        await expect(panel).not.toContainText(locale === 'ja' ? '失敗' : /fail/i);
        await expect(page.getByTestId(SEL.course.predictQuestion)).toHaveText(
          locale === 'ja'
            ? 'PC-D に届く？止まるならどこ？'
            : 'Does it reach PC-D? If it stops, where?',
        );
        await expect(page.getByTestId(SEL.course.send)).toBeDisabled();

        await page.getByTestId(SEL.course.predict('sw-right')).click();
        await page.getByTestId(SEL.course.send).click();

        const verdict = page.getByTestId(SEL.course.verdict);
        await expect(verdict).toHaveText(
          locale === 'ja' ? '予想とちがいました。' : 'Not what you predicted.',
          { timeout: 15_000 },
        );
        await expect(verdict).toHaveAttribute('data-right', 'false');
        await expect(page.getByTestId(SEL.course.predict('pc-a'))).toHaveText(/^✓ /);
        await expect(page.getByTestId(SEL.course.predict('sw-right'))).toHaveText(/^✗ /);
        await expect(page.getByTestId(SEL.course.outcome)).toHaveAttribute('data-arrived', 'no');
      });
    });
  }

  /** TC-3403 — a learner who would rather not guess can still send. */
  test('TC-3403: step 3 can be sent without a prediction, and then gives no verdict', async ({
    page,
    demoPage,
  }) => {
    await openStep(page, () => demoPage.goto('/course'), 2);
    await expect(page.getByTestId(SEL.course.send)).toBeDisabled();
    await page.getByTestId(SEL.course.predictSkip).click();
    await expect(page.getByTestId(SEL.course.outcome)).toHaveAttribute('data-arrived', 'yes', {
      timeout: 15_000,
    });
    await expect(page.getByTestId(SEL.course.verdict)).toHaveCount(0);
  });
});

test.describe('what the switch of step 3 learns', () => {
  test.use({ viewport: VIEWPORTS.desktop, appLocale: 'en' });

  /**
   * TC-3405 — the table under the switch fills as the frames pass: PC-A's row
   * while PC-B is still answering, PC-B's after; a second send adds nothing.
   * TC-3407 — and the second send's result says what was different.
   */
  test('TC-3405, TC-3407: the MAC table fills frame by frame, and a second send says what changed', async ({
    page,
    demoPage,
  }) => {
    await openStep(page, () => demoPage.goto('/course'), 2);
    const table = page.getByTestId(SEL.course.macTable);
    await expect(table).toContainText('(empty)');
    await expect(table.getByTestId(SEL.course.macRow)).toHaveCount(0);

    // Just under the switch box.
    const sw = page.locator('[data-id="sw"]').getByTestId(SEL.canvas.node);
    const swBox = (await sw.boundingBox())!;
    const tableBox = (await table.boundingBox())!;
    expect(tableBox.y).toBeGreaterThanOrEqual(swBox.y + swBox.height);
    expect(tableBox.y).toBeLessThan(swBox.y + swBox.height + 24);
    expect(Math.abs(tableBox.x + tableBox.width - (swBox.x + swBox.width))).toBeLessThan(4);

    await page.getByTestId(SEL.course.predict('no')).click();
    await page.getByTestId(SEL.course.send).click();

    // While PC-B's answer is on show, the switch knows PC-A only.
    const answer = page
      .getByTestId(SEL.canvas.stopBubble)
      .and(page.locator('[data-kind="arpReply"]'));
    await expect(answer).toBeVisible({ timeout: 10_000 });
    const rows = table.getByTestId(SEL.course.macRow);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveText(/aa:00:00:00:00:01\s*port 1 \(PC-A\)/);

    await expect(page.getByTestId(SEL.course.outcome)).toBeVisible({ timeout: 15_000 });
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toHaveText(/aa:00:00:00:00:02\s*port 2 \(PC-B\)/);
    await expect(page.getByTestId(SEL.course.verdict)).toHaveText('As you predicted.');
    await expect(page.getByTestId(SEL.course.again)).toHaveCount(0);

    await page.getByTestId(SEL.course.send).click();
    await expect(page.getByTestId(SEL.course.again)).toHaveText(
      /^This time: no question, and no copy to PC-C\./,
      { timeout: 15_000 },
    );
    await expect(rows).toHaveCount(2);
  });
});

test.describe('on a phone', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'en' });

  /** TC-3408 — PC-A's question stays inside the diagram and off the caption. */
  test("TC-3408: step 3's question bubble stays inside the canvas and clear of the caption", async ({
    page,
    demoPage,
  }) => {
    await openStep(page, () => demoPage.goto('/course'), 2);
    await page.getByTestId(SEL.course.predict('no')).tap();
    await page.getByTestId(SEL.course.send).tap();
    const question = page
      .getByTestId(SEL.canvas.stopBubble)
      .and(page.locator('[data-kind="arpRequest"]'));
    await expect(question).toBeVisible({ timeout: 10_000 });
    const bubble = (await question.boundingBox())!;
    const canvas = (await page.getByTestId(SEL.course.canvas).boundingBox())!;
    const caption = (await page.getByTestId(SEL.course.caption).locator('span').boundingBox())!;
    expect(bubble.x).toBeGreaterThanOrEqual(canvas.x);
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(canvas.x + canvas.width + 0.5);
    expect(bubble.y).toBeGreaterThanOrEqual(canvas.y);
    expect(bubble.y).toBeGreaterThanOrEqual(caption.y + caption.height);
  });

  /** TC-3409 — five devices in two rows: every address at 8 px or more. */
  test('TC-3409: step 6 draws every address at 8 px or more', async ({ page, demoPage }) => {
    await openStep(page, () => demoPage.goto('/course'), 5);
    const addresses = page.getByTestId(SEL.course.diagram).getByTestId(SEL.canvas.nodeIp);
    await expect(addresses).toHaveCount(2);
    const sizes = await addresses.evaluateAll((elements) =>
      elements.map((element) => {
        const drawn = element.getBoundingClientRect().height;
        const laidOut = (element as HTMLElement).offsetHeight;
        return (parseFloat(getComputedStyle(element).fontSize) * drawn) / laidOut;
      }),
    );
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(8);
  });
});
