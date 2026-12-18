import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/harness';
import { SEL } from './selectors';

/**
 * REQ-690..695 — the beginner shapes, the zones, the interface, failure, UDP
 * and enterprise lessons ask before they send, and say how a send went only
 * once its packet has stopped on the diagram.
 */

/** Whether the canvas's packet marker is moving at this moment. */
const moving = (page: Page) =>
  page
    .getByTestId(SEL.canvas.packet)
    .first()
    .getAttribute('data-moving')
    .catch(() => null);

test.describe('desktop', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3645: Minimal asks what crosses the cable first and answers after the packet stops', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/basic/minimal');
    await expect(page.getByTestId('lesson-task-outcome')).toHaveCount(0);
    await page.getByTestId('lesson-task-guess-first-packet').click();
    await page.getByTestId('lesson-task-send').click();
    // While the packet moves, no verdict and no outcome.
    if ((await moving(page)) === 'true') {
      await expect(page.getByTestId('lesson-task-outcome')).toHaveCount(0);
    }
    const verdict = page.getByTestId('lesson-task-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('asked first (ARP)');
    // Again: the Client remembers the address, so the packet goes first.
    await page.getByTestId('lesson-task-again').click();
    await page.getByTestId('lesson-task-guess-first-packet').click();
    await page.getByTestId('lesson-task-send').click();
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText('still remembered');
  });

  test('TC-3646: the zones lesson draws no link through the Web Server and answers each trip', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/areas/dmz');
    await page.getByTestId('dmz-trip-internet-client').click();
    await page.getByTestId('dmz-guess-routers-stopped').click();
    await page.getByTestId('dmz-send').click();
    const verdict = page.getByTestId('dmz-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('no rule is set');
    await expect(page.getByTestId('dmz-guess-routers-both')).toContainText('✓');
  });

  test('TC-3647: the interface lesson sends nothing on open, and its record waits for the guess', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/interface-aware');
    await expect(page.getByTestId('interface-send')).toBeDisabled();
    expect(await demoPage.traces()).toHaveLength(0);
    await page.getByTestId('interface-guess-exit-eth1').click();
    await page.getByTestId('interface-send').click();
    await expect(page.getByTestId('interface-verdict')).toHaveAttribute('data-right', 'true');
    const timeline = page.getByTestId('lesson-trace-timeline');
    await expect(timeline).toBeVisible();
    // The record is tall enough to read, not a sliver under the challenges.
    expect((await timeline.boundingBox())!.height).toBeGreaterThan(120);
  });

  test('TC-3648: the failure lesson asks again after each cut and explains a switched-off router', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/failure');
    expect(await demoPage.traces()).toHaveLength(0);
    await page.getByTestId('failure-guess-end-via-r2').click();
    await page.getByTestId('failure-send').click();
    await expect(page.getByTestId('failure-verdict')).toHaveAttribute('data-right', 'true');

    const panel = page.getByTestId('failure-toggle-panel');
    await panel.locator('[role="switch"][aria-label*="R-2"]').first().click();
    // A new network is a new question.
    await expect(page.getByTestId('failure-verdict')).toHaveCount(0);
    await page.getByTestId('failure-guess-end-via-r3').click();
    await page.getByTestId('failure-send').click();
    const verdict = page.getByTestId('failure-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'false');
    await expect(verdict).toContainText('A static route does not notice');
  });

  test('TC-3769: with R-2 off before the first send, R-1’s ARP goes unanswered and the lesson says so', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/simulation/failure');
    const panel = page.getByTestId('failure-toggle-panel');
    await panel.locator('[role="switch"][aria-label*="R-2"]').first().click();
    await page.getByTestId('failure-guess-end-dropped').click();
    await page.getByTestId('failure-send').click();
    const verdict = page.getByTestId('failure-verdict');
    await expect(verdict).toHaveAttribute('data-right', 'true');
    await expect(verdict).toContainText(
      'R-1 asked by ARP for 172.16.0.2 (R-2), and nobody answered',
    );
    await expect(verdict).toContainText('host unreachable');
  });

  test('TC-3649: the enterprise devices are drawn, not folded, at 1280×720', async ({
    page,
    demoPage,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await demoPage.goto('/simulation/enterprise');
    await expect(page.getByTestId(SEL.canvas.node)).toHaveCount(10);
    await expect(page.getByTestId(SEL.canvas.areaCluster)).toHaveCount(0);
  });
});

test.describe('phone', () => {
  test.use({ appLocale: 'ja', viewportPreset: 'phone' });

  test('TC-3650: on a phone the UDP diagram stays in view while the pieces cross', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/networking/udp');
    await expect(page.getByTestId(SEL.pinnedLesson.diagram)).toBeVisible();
    await page.getByTestId('udp-send-large').tap();
    await page.getByTestId('udp-pieces-guess-3').tap();
    await expect(page.getByTestId(SEL.canvas.packet).first()).toBeVisible();
    const shown = await page.getByTestId(SEL.canvas.root).evaluate((canvas) => {
      const box = canvas.getBoundingClientRect();
      return (Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)) / box.height;
    });
    expect(shown).toBeGreaterThanOrEqual(0.99);
    await expect(page.getByTestId('udp-fragments')).toBeVisible({ timeout: 15_000 });
  });
});
