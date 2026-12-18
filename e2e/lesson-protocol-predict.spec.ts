import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * REQ-729, REQ-730 — PLPMTUD, DHCP relay, spine-leaf, PIM, Wi-Fi roaming and
 * modern Wi-Fi ask before they send, and give no verdict while the packet moves.
 */

interface Lesson {
  readonly path: string;
  /** Clicks up to the send of the first question. */
  readonly guess: (page: Page) => Promise<void>;
  readonly send: string;
  readonly verdict: string;
  /** The marker (or clock) whose `data-moving` says the packet still moves. */
  readonly marker: string;
  /** The lesson's own diagram, if it draws one. */
  readonly diagram?: string;
}

const click = (id: string) => (page: Page) => page.getByTestId(id).click();

const LESSONS: readonly Lesson[] = [
  {
    path: '/networking/plpmtud',
    guess: async (page) => {
      await page.getByTestId('plpmtud-guess-binary').click();
      await page.getByTestId('plpmtud-reveal-button').click();
      await page.getByTestId('plpmtud-step-guess-lost').click();
    },
    send: 'plpmtud-step-send',
    verdict: 'plpmtud-step-verdict',
    marker: 'plpmtud-flight-packet',
    diagram: 'plpmtud-flight',
  },
  {
    path: '/networking/dhcp-relay',
    guess: click('relay-guess-offer-giaddr'),
    send: 'relay-send',
    verdict: 'relay-verdict',
    marker: 'relay-flight-packet',
    diagram: 'relay-flight',
  },
  {
    path: '/networking/spine-leaf',
    guess: click('sl-guess-moved-9'),
    send: 'sl-send',
    verdict: 'sl-verdict',
    marker: 'sl-flows-packet',
    diagram: 'sl-flows',
  },
  {
    path: '/networking/pim',
    guess: click('pim-guess-via-rp-r6'),
    send: 'pim-send',
    verdict: 'pim-verdict',
    marker: 'pim-flight-packet',
    diagram: 'pim-flight',
  },
  {
    path: '/networking/wifi-roaming',
    guess: click('roam-guess-call-only-ft'),
    send: 'roam-send',
    verdict: 'roam-verdict',
    marker: 'roam-clock',
  },
  {
    path: '/networking/modern-wifi',
    guess: click('wifi-guess-faster-ofdma'),
    send: 'wifi-send',
    verdict: 'wifi-verdict',
    marker: 'wifi-airtime',
  },
];

/** Guess, send, check nothing is judged while it moves, and wait for the verdict. */
async function sendAndWait(page: Page, lesson: Lesson) {
  await expect(page.getByTestId(lesson.verdict)).toHaveCount(0);
  await lesson.guess(page);
  await page.getByTestId(lesson.send).click();
  const marker = page.getByTestId(lesson.marker).first();
  if ((await marker.getAttribute('data-moving').catch(() => null)) === 'true') {
    await expect(page.getByTestId(lesson.verdict)).toHaveCount(0);
  }
  await expect(page.getByTestId(lesson.verdict)).toBeVisible({ timeout: 10_000 });
}

test.describe('desktop', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  for (const lesson of LESSONS) {
    test(`TC-3734: ${lesson.path} gives no verdict while its packet moves`, async ({
      page,
      demoPage,
    }) => {
      await demoPage.goto(lesson.path);
      await sendAndWait(page, lesson);
    });
  }
});

for (const [name, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['1280×720', { width: 1280, height: 720 }],
] as const) {
  test.describe(name, () => {
    test.use({ appLocale: 'en', viewport, hasTouch: name === 'phone' });

    for (const lesson of LESSONS) {
      test(`TC-3735: ${lesson.path} at ${name}: the verdict shows, no sideways scroll, diagram text ≥ 9 px`, async ({
        page,
        demoPage,
      }) => {
        await demoPage.goto(lesson.path);
        await sendAndWait(page, lesson);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(1);
        if (lesson.diagram) {
          const smallest = await page.getByTestId(lesson.diagram).evaluate((svg) => {
            const box = (svg as SVGSVGElement).viewBox.baseVal;
            const scale = svg.getBoundingClientRect().width / box.width;
            const sizes = [...svg.querySelectorAll('text')].map(
              (text) => Number(text.getAttribute('font-size') ?? 12) * scale,
            );
            return Math.min(...sizes);
          });
          expect(smallest).toBeGreaterThanOrEqual(9);
        }
      });
    }
  });
}
