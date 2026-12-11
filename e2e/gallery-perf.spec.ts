import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * The home page's first load and what it costs a phone (REQ-566..568): the
 * gallery shows without the simulation engine's layer code, its links still
 * lead where they did, and its rendering stays within a generous budget.
 */

/**
 * The engine's layer code: the module that registers it (`demo/registerLayers.ts`
 * in dev, its chunk built), the layers' own entry modules in dev, and the
 * router's forwarder, which only a layer loads, built.
 */
const LAYER_CODE =
  /\/demo\/registerLayers\.ts|\/assets\/registerLayers-[\w-]+\.js|\/src\/layers\/l\d-[\w-]+\/index\.ts|\/assets\/RouterForwarder-[\w-]+\.js/;

/** Built-demo timings are the site's; the dev server's say nothing about it. */
const DEV_SERVER = process.env.E2E_DEV === '1';

declare global {
  interface Window {
    /** When the first lesson card was added to the page, in ms since navigation. */
    __firstCardAt?: number;
    /** Every main-thread task over 50 ms: [start, duration], Chromium only. */
    __longTasks?: [number, number][];
  }
}

/** Record, from the first byte, when the first card appears and every long task. */
async function instrument(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__longTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          window.__longTasks?.push([entry.startTime, entry.duration]);
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // No long-task timing outside Chromium.
    }
    new MutationObserver((_, observer) => {
      if (document.querySelector('[data-testid="gallery-card"]')) {
        window.__firstCardAt = performance.now();
        observer.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

test.describe('the home page on a phone', () => {
  test.use({ viewportPreset: 'phone' });

  // TC-3361
  test('the gallery shows and searches without the engine’s layer code', async ({ page }) => {
    const layerRequests: string[] = [];
    await page.route(LAYER_CODE, (route) => {
      layerRequests.push(route.request().url());
      return route.abort();
    });

    await page.goto('/#/');
    const gallery = page.getByTestId(SEL.gallery.root);
    await expect(page.getByTestId(SEL.gallery.heading)).toBeVisible();
    await expect(page.getByTestId(SEL.course.banner)).toBeVisible();
    const cards = gallery.getByTestId(SEL.gallery.card);
    await expect(cards.first()).toBeVisible();
    const all = await cards.count();

    await gallery.getByRole('searchbox').fill('ARP');
    await expect.poll(() => cards.count()).toBeLessThan(all);
    await expect(cards.first()).toContainText('ARP');
    expect(layerRequests).toEqual([]);
  });

  // TC-3362
  test('a lesson opened from the gallery draws the engine’s devices', async ({ page }) => {
    await page.goto('/#/');
    await page.locator('a[href$="#/routing/multi-hop"]').first().click();
    await expect(page).toHaveURL(/#\/routing\/multi-hop$/);
    await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();
    expect(await page.getByTestId(SEL.canvas.node).count()).toBeGreaterThan(1);
  });

  // TC-3363
  test('a card’s Open and Compare links open their routes', async ({ page }) => {
    await page.goto('/#/');
    const open = page.getByTestId(SEL.gallery.cardOpen).first();
    const href = await open.getAttribute('href');
    expect(href).toMatch(/^#\/[\w/-]+$/);
    await open.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByTestId(SEL.app.root)).toBeVisible();

    await page.goto('/#/');
    const compare = page.getByTestId(SEL.gallery.compareLink).first();
    await compare.scrollIntoViewIfNeeded();
    await compare.click();
    await expect(page).toHaveURL(/#\/compare\/[\w-]+\/[\w-]+$/);
  });

  // TC-3364
  test('the first lesson card shows within 8 s', { tag: '@perf' }, async ({ page }) => {
    test.skip(DEV_SERVER, 'the dev server’s timings are not the site’s');
    await instrument(page);
    await page.goto('/#/');
    await expect(page.getByTestId(SEL.gallery.card).first()).toBeAttached();
    const firstCardAt = await page.evaluate(() => window.__firstCardAt ?? Infinity);
    expect(firstCardAt).toBeLessThan(8000);
  });

  test.describe('in Chromium with the CPU slowed 4×', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'long-task timing is Chromium’s');
    test.skip(DEV_SERVER, 'the dev server’s timings are not the site’s');

    test.beforeEach(async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await instrument(page);
      await page.goto('/#/');
      await expect(page.getByTestId(SEL.gallery.card).first()).toBeAttached();
    });

    // TC-3365
    test('no task before the cards show is over 1500 ms', { tag: '@perf' }, async ({ page }) => {
      const before = await page.evaluate(() =>
        (window.__longTasks ?? [])
          .filter(([start]) => start < (window.__firstCardAt ?? Infinity))
          .map(([, duration]) => Math.round(duration)),
      );
      expect(Math.max(0, ...before)).toBeLessThanOrEqual(1500);
    });

    // TC-3366
    test(
      'scrolling the gallery top to bottom has no task over 250 ms',
      { tag: '@perf' },
      async ({ page }) => {
        const during = await page.evaluate(async () => {
          const from = performance.now();
          const height = document.documentElement.scrollHeight;
          for (let y = 0; y <= height; y += 400) {
            window.scrollTo(0, y);
            await new Promise((frame) => requestAnimationFrame(frame));
          }
          // The last frame's work is reported once it has ended.
          await new Promise((later) => setTimeout(later, 300));
          return (window.__longTasks ?? [])
            .filter(([start]) => start >= from)
            .map(([, duration]) => Math.round(duration));
        });
        expect(Math.max(0, ...during)).toBeLessThanOrEqual(250);
      },
    );
  });
});
