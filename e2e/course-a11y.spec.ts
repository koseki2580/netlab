import AxeBuilder from '@axe-core/playwright';
import { excludingCanvasInternals } from './axe';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test.use({ viewportPreset: 'wide' });

/**
 * The accessibility sweeps walk the gallery's categories, and the course is
 * not one of them — it is reached from a banner. So the page a beginner is now
 * told to start with was the one page neither sweep looked at.
 *
 * Both themes, because the light palette is where the contrast failures were:
 * the first light-theme scan found sixty-six across twenty-two lessons.
 */
async function scan(page: import('@playwright/test').Page) {
  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  return results.violations;
}

/** TC-136 — the course is usable in the dark theme a dark system opens it in. */
test('the course has no accessibility violations', async ({ page, demoPage }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    try {
      window.localStorage.removeItem('netlab-course-step');
    } catch {
      /* a first visit has nothing stored anyway */
    }
  });
  await demoPage.goto('/course');
  await expect(page.getByTestId(SEL.course.title)).toBeVisible();

  expect(await scan(page)).toEqual([]);

  // The result panel is half the page and only exists after a run, so scanning
  // before pressing would miss it entirely.
  await page.getByTestId(SEL.course.send).click();
  await expect(page.getByTestId(SEL.course.outcome)).toBeVisible();

  expect(await scan(page)).toEqual([]);
});

/** TC-137 — and in the light theme, where the contrast failures live. */
test('the course has no accessibility violations in light', async ({ page, galleryPage }) => {
  await page.goto('/#/');
  await expect(page.getByTestId(SEL.gallery.heading)).toBeVisible();
  // Dark first: the gallery opens light, and a setting is only remembered once
  // it changes, so choosing Light alone would leave nothing stored.
  await galleryPage.chooseTheme('dark');
  await galleryPage.chooseTheme('light');

  await page.goto('/#/course');
  await expect(page.getByTestId(SEL.course.title)).toBeVisible();

  expect(await scan(page)).toEqual([]);
});

/**
 * TC-138 — the finished course is a page of its own, and the last thing a
 * beginner sees.
 */
for (const colorScheme of ['dark', 'light'] as const) {
  test(`the finished course has no accessibility violations (${colorScheme})`, async ({
    page,
    demoPage,
  }) => {
    test.setTimeout(180_000);
    // Both themes: with nothing stored the course follows the system (REQ-557).
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => {
      try {
        window.localStorage.removeItem('netlab-course-step');
      } catch {
        /* a first visit has nothing stored anyway */
      }
    });
    await demoPage.goto('/course');
    await expect(page.getByTestId(SEL.course.title)).toBeVisible();

    while ((await page.getByTestId(SEL.course.finished).count()) === 0) {
      // The last step asks which row of the routing table the router will use (REQ-461).
      const predict = page.getByTestId(SEL.course.guess('192.168.1.0/24'));
      if ((await predict.count()) > 0) await predict.click();
      // Steps 3 and 4 ask what will happen first (REQ-586).
      for (const choice of ['yes', 'pc-a']) {
        const pick = page.getByTestId(SEL.course.predict(choice));
        if ((await pick.count()) > 0) await pick.click();
      }
      await page.getByTestId(SEL.course.send).click();
      await expect(page.getByTestId(SEL.course.next)).toBeVisible();
      await page.getByTestId(SEL.course.next).click();
    }

    expect(await scan(page)).toEqual([]);
  });
}
