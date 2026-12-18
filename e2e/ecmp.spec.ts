import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures/harness';
import { excludingCanvasInternals } from './axe';
import { SEL } from './selectors';

test('ECMP demo hashes flows across equal-cost next hops', async ({ page, demoPage }) => {
  await demoPage.goto('/networking/ecmp');

  await page.getByTestId(SEL.demo.ecmpSend).click();

  const traceLog = page.getByTestId(SEL.demo.traceLog).first();
  await expect(traceLog).toContainText('bucket');
  await expect(traceLog).toContainText('via 10.0.12.2');
  await expect(traceLog).toContainText('via 10.0.13.2');

  const results = await excludingCanvasInternals(new AxeBuilder({ page }))
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

/** REQ-449 — reached by what the engine did with a flow the learner picked and sent alone. */
test.describe('challenges', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-2895: the challenges show from the start; a burst flow sent alone via Spine 2 reaches same-flow-same-path', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ecmp');
    const first = page.getByTestId('challenge-same-flow-same-path');
    await expect(first).toHaveAttribute('data-reached', 'false');
    await expect(page.getByTestId('challenge-same-flow-same-path-hint')).toHaveCount(0);
    await page.getByTestId('challenge-same-flow-same-path-hint-button').click();
    await expect(page.getByTestId('challenge-same-flow-same-path-hint')).toBeVisible();

    // Pressing the eight-flow send twice no longer reaches anything.
    await page.getByTestId(SEL.demo.ecmpSend).click();
    await demoPage.waitForTraceCount(8);
    await page.getByTestId(SEL.demo.ecmpSend).click();
    await demoPage.waitForTraceCount(16);
    await expect(first).toHaveAttribute('data-reached', 'false');

    // Flow 3 (source port 49154) went via 10.0.13.2 in the burst: send it alone.
    await page.getByTestId('ecmp-single-port').selectOption('49154');
    await page.getByTestId('ecmp-send-single').click();
    await expect(page.getByTestId('ecmp-single-decision-1')).toContainText('via 10.0.13.2');
    await expect(first).toHaveAttribute('data-reached', 'true');
    await expect(page.getByTestId('challenge-same-flow-same-path-why')).toContainText(
      '10.0.0.10:49154 → 10.0.4.10:443 UDP',
    );
    await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
  });
});

/** REQ-747, REQ-749: the timeline keeps pace with the packet while it travels. */
test.describe('the timeline keeps pace with the packet', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3777: while the packet travels the timeline lists fewer rows than once it rests', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/ecmp');
    // Watch the marker and the rows from before the send until the packet rests.
    const watching = page.evaluate(
      () =>
        new Promise<{ moving: { rows: number; reached: string | null }[] }>((resolve) => {
          const moving: { rows: number; reached: string | null }[] = [];
          const started = performance.now();
          let seen = false;
          const look = () => {
            const marker = document.querySelector('[data-testid="canvas-packet"]');
            const rows = document.querySelectorAll('[data-testid="trace-hop"]').length;
            if (marker?.getAttribute('data-moving') === 'true') {
              seen = true;
              moving.push({ rows, reached: marker.getAttribute('data-reached-step') });
            } else if (seen || performance.now() - started > 10000) {
              resolve({ moving });
              return;
            }
            requestAnimationFrame(look);
          };
          look();
        }),
    );
    await page.getByTestId('ecmp-send-single').click();
    const { moving } = await watching;
    const rested = page.getByTestId('trace-hop');
    await expect(rested.first()).toBeAttached();
    const restRows = await rested.count();

    expect(moving.length).toBeGreaterThan(0);
    expect(moving.some(({ reached }) => reached !== null)).toBe(true);
    expect(Math.min(...moving.map(({ rows }) => rows))).toBeLessThan(restRows);
    // The rows grow with the packet, never shrink.
    const counts = moving.map(({ rows }) => rows);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
  });
});
