import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

test(
  'Gallery locale toggle switches to Japanese and persists',
  { tag: '@smoke' },
  async ({ page, galleryPage }) => {
    await page.goto('/#/');
    await expect(page.getByTestId(SEL.gallery.heading)).toContainText(
      'Learn networking by watching real packets move',
    );

    await galleryPage.toggleJapaneseLocale();
    await expect(page.getByTestId(SEL.gallery.heading)).toContainText(
      'パケットの動きを見て、ネットワークを学ぶ',
    );

    await page.reload();
    await expect(page.getByTestId(SEL.gallery.heading)).toContainText(
      'パケットの動きを見て、ネットワークを学ぶ',
    );
  },
);
