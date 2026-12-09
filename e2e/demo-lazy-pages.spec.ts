import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/** A lesson page's own module: `demo/<dir>/<Name>Demo.tsx` in dev, `<Name>Demo-<hash>.js` built. */
const LESSON_PAGE_CODE = /\/demo\/[\w-]+\/\w+Demo\.tsx|\/assets\/\w+Demo-[\w-]+\.js/;

test.describe('demo pages load on demand (REQ-560..562)', () => {
  // TC-3356
  test('the home page downloads no lesson page', { tag: '@smoke' }, async ({ page }) => {
    const lessonRequests: string[] = [];
    page.on('request', (request) => {
      if (LESSON_PAGE_CODE.test(new URL(request.url()).pathname))
        lessonRequests.push(request.url());
    });

    await page.goto('/#/');
    await expect(page.locator('a[href$="#/networking/arp"]').first()).toBeVisible();

    expect(lessonRequests).toEqual([]);
  });

  // TC-3350
  test('a deep link opens its lesson directly', async ({ page }) => {
    await page.goto('/#/networking/arp');
    await expect(page.getByTestId(SEL.app.root)).toBeVisible();
    await expect(page).toHaveURL(/#\/networking\/arp$/);
  });

  // TC-3351
  test('a lesson opened from the gallery loads and shows', async ({ page }) => {
    await page.goto('/#/');
    await page.locator('a[href$="#/networking/arp"]').first().click();
    await expect(page).toHaveURL(/#\/networking\/arp$/);
    await expect(page.getByTestId(SEL.app.root)).toBeVisible();
  });

  // TC-3353
  test('the first load is not blank while the app code is on the way', async ({ page }) => {
    // Hold the app's entry module back, as a slow network would.
    await page.route(/\/demo\/main\.tsx|\/assets\/index-[\w-]+\.js/, () => {});
    await page.goto('/#/', { waitUntil: 'commit' });

    const status = page.getByRole('status');
    await expect(status).toContainText('Loading… / 読み込み中…');
    await expect(status).toBeVisible();
  });

  // TC-3358
  test('a lesson whose code cannot load says so and leads back to the gallery', async ({
    page,
  }) => {
    // The network refuses the ARP lesson's own module, every time.
    await page.route(/\/demo\/networking\/ArpDemo\.tsx|\/assets\/ArpDemo-[\w-]+\.js/, (route) =>
      route.abort(),
    );
    await page.goto('/#/networking/arp');

    const failed = page.getByTestId(SEL.app.loadFailed);
    await expect(failed).toHaveAttribute('role', 'alert');
    await expect(failed).toContainText('This page could not be loaded');
    await expect(page.getByTestId(SEL.app.loadRetry)).toBeVisible();
    await page.getByTestId(SEL.app.loadHome).click();
    await expect(page.locator('a[href$="#/networking/arp"]').first()).toBeVisible();
  });
});
