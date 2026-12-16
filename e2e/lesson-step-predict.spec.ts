import { expect, test } from './fixtures/harness';

/** TC-3561, TC-3562 — the Step-by-Step lesson asks for R-1's row before the packet moves (REQ-650). */
test.describe('at 1280×720 in English', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('TC-3561: a wrong row is predicted, the packet waits at the Client, and the verdict waits for R-1', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/step');
    const send = page.getByTestId('step-send');
    await expect(send).toBeDisabled();
    await expect(page.getByTestId('step-r1-routes')).toContainText('203.0.113.128/25');
    expect(await demoPage.traces()).toHaveLength(0);

    await page.getByTestId('step-destination-host-c').click();
    await page.getByTestId('step-guess-p24').click();
    await send.click();
    await demoPage.waitForTraceCount(1);
    // It waits where it was made: nothing has been decided yet.
    const marker = page.getByTestId('canvas-packet');
    await expect(marker).toHaveAttribute('data-at', 'client-1');
    await expect(page.getByTestId('step-verdict')).toHaveCount(0);

    const verdict = page.getByTestId('step-verdict');
    const next = page.getByTestId('demo-primary-action');
    await expect(async () => {
      if ((await verdict.count()) === 0) await next.click();
      await expect(verdict).toBeVisible({ timeout: 2500 });
    }).toPass({ timeout: 30_000 });
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('3 rows match 203.0.113.200');
    await expect(verdict).toContainText('203.0.113.128/25');
    await expect(verdict).toContainText('R-4');
    await expect(page.getByTestId('step-route-verdict').first()).toContainText('203.0.113.128/25');

    await page.getByTestId('step-again').click();
    await expect(send).toBeDisabled();
    await expect(page.getByTestId('step-verdict')).toHaveCount(0);
  });
});

test.describe('on a phone, in Japanese', () => {
  test.use({ viewportPreset: 'phone', appLocale: 'ja' });

  test('TC-3562: the packet is stepped beside the diagram and the verdict says the prediction was right', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/step');
    await page.getByTestId('step-destination-host-a').tap();
    await page.getByTestId('step-guess-default').tap();
    await page.getByTestId('step-send').tap();
    const verdict = page.getByTestId('step-verdict');
    const next = page.getByTestId('lesson-step');
    await expect(async () => {
      if ((await verdict.count()) === 0) await next.tap();
      await expect(verdict).toBeVisible({ timeout: 2500 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('netlab-canvas')).toBeInViewport({ ratio: 0.9 });
    await expect(verdict).toBeInViewport();
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText('予想どおりです');
    await expect(verdict).toContainText('0.0.0.0/0');
  });
});
