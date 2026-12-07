import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';

/**
 * TC-3231 (REQ-500) — the IPv6 ND timeline shows only what has happened up to
 * the slider's event: the first goal's estimate comes before it, the state bar
 * never runs ahead of the marker, and the 48 s outcome shows only at the end.
 */
test.use({ appLocale: 'en', viewportPreset: 'desktop' });

/** The right edge of the painted state bar and the marker's x, in SVG units. */
async function barAndMarker(page: Page) {
  return page.getByTestId('nd-timeline').evaluate((card) => {
    const svg = card.querySelector('svg')!;
    const right = Math.max(
      0,
      ...[...svg.querySelectorAll('rect')].map(
        (r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width')),
      ),
    );
    return { right, marker: Number(svg.querySelector('line')!.getAttribute('x1')) };
  });
}

test('TC-3231: the estimate comes first, and the timeline reveals events only as the learner steps', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/networking/ipv6-nd');
  await page.getByTestId('nd-guess-resolve-again').click();
  await page.getByTestId('nd-reveal-button').click();

  const reveal = page.getByTestId('nd-reveal');
  await expect(reveal).toContainText('Step through the timeline');
  await expect(reveal).not.toContainText(/\d+ s\b/);

  // The first goal's estimate sits above the timeline that answers it.
  const estimate = page.getByTestId('challenge-when-given-up-estimate-input');
  const timeline = page.getByTestId('nd-timeline');
  const estimateBox = (await estimate.boundingBox())!;
  const timelineBox = (await timeline.boundingBox())!;
  expect(estimateBox.y).toBeLessThan(timelineBox.y);

  await expect(page.locator('[data-testid^="nd-event-"]')).toHaveCount(1);
  await expect(timeline).not.toContainText('48 s');
  await expect(page.getByTestId('nd-final')).toHaveCount(0);
  await expect(page.getByTestId('nd-why')).toHaveCount(0);

  const slider = page.getByTestId('nd-step');
  await slider.fill('4');
  await expect(page.locator('[data-testid^="nd-event-"]')).toHaveCount(5);
  await expect(page.getByTestId('nd-event-4')).toContainText('40 s');
  await expect(page.getByTestId('nd-event-4')).toContainText('DELAY');
  await expect(timeline).not.toContainText('48 s');
  const mid = await barAndMarker(page);
  expect(mid.right).toBeGreaterThan(0);
  expect(mid.right).toBeLessThanOrEqual(mid.marker + 0.5);

  await slider.fill('9');
  await expect(page.getByTestId('nd-event-9')).toContainText('48 s');
  await expect(page.getByTestId('nd-final')).toContainText('entry is gone at 48 s');
  await expect(page.getByTestId('nd-why')).toContainText('a STALE entry is still used');
  const end = await barAndMarker(page);
  expect(end.right).toBeLessThanOrEqual(end.marker + 0.5);
  await page.screenshot({ path: 'test-results/nd-progressive-end.png', fullPage: false });
});
