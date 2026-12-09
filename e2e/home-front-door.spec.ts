import AxeBuilder from '@axe-core/playwright';
import { undecidedContrastFailures } from './axe';
import { expect, test } from './fixtures/harness';
import { settled } from './fixtures/settle';
import { SEL } from './selectors';

/**
 * The demo's front door (REQ-555, REQ-557..559): what the home page says
 * netlab is, the theme and language a first visit gets, and an accessibility
 * scan of the gallery in each theme, language and screen size.
 */

const PITCH_EN = 'Learn networking by watching real packets move';
const PITCH_JA = 'パケットの動きを見て、ネットワークを学ぶ';

function brightness(colour: string): number {
  const [r = 0, g = 0, b = 0] = (colour.match(/\d+/g) ?? []).map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function lessonBackground(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="netlab-root"]');
    return root ? getComputedStyle(root).backgroundColor : '';
  });
}

async function openLesson(page: import('@playwright/test').Page): Promise<number> {
  await page.goto('/#/routing/client-server');
  await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
  return brightness(await settled(() => lessonBackground(page), { what: 'the background' }));
}

test.describe('desktop', () => {
  test.use({ viewportPreset: 'wide' });

  test('TC-3341 Copy puts the install command on the clipboard', async ({ page }) => {
    // A clipboard the page can write in every browser engine, read back here.
    await page.addInitScript(() => {
      const copied: string[] = [];
      (window as unknown as { __copied: string[] }).__copied = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copied.push(text);
          },
        },
      });
    });
    await page.goto('/#/');
    await expect(page.getByTestId(SEL.gallery.heading)).toHaveText(PITCH_EN);
    await expect(page.getByTestId(SEL.gallery.installCommand)).toHaveText(
      'npm i @koseki2580/netlab',
    );

    const copy = page.getByTestId(SEL.gallery.installCopy);
    await expect(copy).toHaveText('Copy');
    await copy.click();
    await expect(copy).toHaveText('Copied');
    expect(
      await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied),
    ).toEqual(['npm i @koseki2580/netlab']);

    await expect(page.getByTestId(SEL.gallery.devLink('npm'))).toHaveAttribute(
      'href',
      'https://www.npmjs.com/package/@koseki2580/netlab',
    );
    await expect(page.getByTestId(SEL.gallery.devLink('github'))).toHaveAttribute(
      'href',
      'https://github.com/koseki2580/netlab',
    );
    await expect(page.getByTestId(SEL.gallery.devLink('api'))).toHaveAttribute(
      'href',
      'https://github.com/koseki2580/netlab#api-reference',
    );
    await expect(page.getByTestId(SEL.gallery.devLink('embed'))).toHaveAttribute('href', '#/embed');
  });

  test('TC-3345 a dark system gets a dark gallery and lesson until Light is chosen', async ({
    page,
    galleryPage,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/#/');
    await expect(page.getByTestId(SEL.gallery.themeMode('dark'))).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await openLesson(page), 'the lesson is dark too').toBeLessThan(80);

    await page.goto('/#/');
    await expect(page.getByTestId(SEL.gallery.heading)).toBeVisible();
    await galleryPage.chooseTheme('light');
    expect(await openLesson(page), 'the chosen Light wins over the system').toBeGreaterThan(180);
  });

  test.describe('in a Japanese browser', () => {
    test.use({ locale: 'ja-JP' });

    test('TC-3347 opens in Japanese, and a chosen English sticks', async ({ page }) => {
      await page.goto('/#/');
      await expect(page.getByTestId(SEL.gallery.heading)).toHaveText(PITCH_JA);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ja');

      await page.getByTestId(SEL.gallery.localeToggleEn).click();
      await expect(page.getByTestId(SEL.gallery.heading)).toHaveText(PITCH_EN);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');

      await page.reload();
      await expect(page.getByTestId(SEL.gallery.heading)).toHaveText(PITCH_EN);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    });
  });
});

/** TC-3349 — axe on the gallery, every theme and language, desktop and phone. */
const SCANS = [
  { preset: 'wide', scheme: 'light', locale: 'en-US' },
  { preset: 'wide', scheme: 'dark', locale: 'ja-JP' },
  { preset: 'phone', scheme: 'light', locale: 'ja-JP' },
  { preset: 'phone', scheme: 'dark', locale: 'en-US' },
] as const;

for (const scan of SCANS) {
  test.describe(`TC-3349 the gallery, ${scan.preset}, ${scan.scheme}, ${scan.locale}`, () => {
    test.use({ viewportPreset: scan.preset, locale: scan.locale });

    test('has no accessibility violations', async ({ page }) => {
      await page.emulateMedia({ colorScheme: scan.scheme });
      await page.goto('/#/');
      await expect(page.getByTestId(SEL.gallery.heading)).toHaveText(
        scan.locale === 'ja-JP' ? PITCH_JA : PITCH_EN,
      );
      await expect(page.getByTestId('gallery-card').first()).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      expect(await undecidedContrastFailures(page, results)).toEqual([]);
    });
  });
}

test.describe('TC-3349 a long category on a phone', () => {
  test.use({ viewportPreset: 'phone' });

  test('shows six lessons, then all of them', async ({ page }) => {
    await page.goto('/#/');
    // The longest category on a phone: the network areas, more than six lessons.
    const showAll = page.getByTestId(SEL.gallery.showAll('areas'));
    await expect(showAll).toBeVisible();
    const total = Number((await showAll.textContent())?.match(/\d+/)?.[0]);
    expect(total).toBeGreaterThan(6);

    const cards = page.locator('section#areas').getByTestId('gallery-card');
    await expect(cards.filter({ visible: true })).toHaveCount(6);

    await showAll.tap();
    await expect(cards.filter({ visible: true })).toHaveCount(total);
    await expect(showAll).toHaveCount(0);
  });
});
