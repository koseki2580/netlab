import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-787 — the Japanese gallery names its tags in Japanese, and the filter keeps
 * the tag key in its address (TC-3857).
 */
test.use({ appLocale: 'ja', viewport: { width: 1280, height: 720 } });

test('TC-3857: the 演習 chip filters the Japanese gallery and the address keeps tags=Drill', async ({
  page,
}) => {
  // The whole catalogue, with its filters, as a returning learner sees it.
  await page.addInitScript(() => window.localStorage.setItem('netlab-audience', 'pro'));
  await page.goto('/');
  const drill = page.getByTestId(SEL.gallery.tagChip('Drill'));
  await expect(drill).toBeVisible();
  await expect(drill).toContainText('演習');
  await expect(drill).not.toContainText('Drill');

  await drill.click();
  await expect(drill).toHaveAttribute('aria-checked', 'true');
  const active = page.getByTestId(SEL.gallery.activeFilters);
  await expect(active).toContainText('演習');
  await expect(active).not.toContainText('Drill');
  await expect.poll(() => new URL(page.url()).searchParams.get('tags')).toBe('Drill');
  const cards = page.getByTestId(SEL.gallery.card);
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toContainText('演習');
});
