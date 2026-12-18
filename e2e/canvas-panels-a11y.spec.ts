import AxeBuilder from '@axe-core/playwright';
import { excludingCanvasInternals, undecidedContrastFailures } from './axe';
import { expect, test } from './fixtures/harness';

/**
 * The canvas and its panels for a keyboard and screen-reader learner
 * (REQ-709..REQ-713), on the multi-hop lesson: a TTL 2 ping is dropped at R-2.
 */
async function sendTtl2Ping(page: import('@playwright/test').Page) {
  await page.getByTestId('ttl-ping-up').click();
  await page.getByTestId('ttl-ping-send').click();
  await expect(page.getByTestId('ttl-ping-answer')).toBeVisible({ timeout: 15_000 });
}

test.describe('the canvas and its panels by keyboard and screen reader', () => {
  test.use({ appLocale: 'en', viewportPreset: 'desktop' });

  test('TC-3689: the rest is announced, and the timeline is walked with the arrow keys', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    await demoPage.dismissBrief();
    const announcer = page.getByTestId('canvas-announcer');
    await expect(announcer).toHaveAttribute('role', 'status');
    await expect(announcer).toHaveText('');
    // The traceroute leaves its last probe's journey on the diagram, unstepped.
    await page.getByTestId('traceroute-run').click();
    await expect(announcer).toContainText('Reached Server; the reply came back to Client.', {
      timeout: 15_000,
    });

    const rows = page.getByRole('option');
    await rows.first().focus();
    await expect(page.locator('[role="option"][tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('End');
    await expect(rows.last()).toBeFocused();
    await expect(page.getByTestId('canvas-packet')).toHaveAttribute('data-at', 'client-1');
  });

  test('TC-3690: Enter on a device moves into its panel; Escape brings the focus back', async ({
    page,
    demoPage,
  }) => {
    await demoPage.goto('/routing/multi-hop');
    await demoPage.dismissBrief();
    const device = page.locator('[data-id="router-1"][role="button"]');
    await expect(device).toHaveAttribute('aria-expanded', 'false');
    await expect(device).toHaveAttribute('aria-description', 'router');
    // Arrive by Tab, as a keyboard learner does (a scripted focus after a click is not keyboard focus).
    // Retried: while the diagram first mounts its devices are moved once in the DOM, and Firefox
    // drops the focus of a moved element.
    await expect(async () => {
      await device.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(device).toBeFocused({ timeout: 1_000 });
    }).toPass();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeFocused();
    await expect(device).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(device).toBeFocused();
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`TC-3691: the hop panels pass contrast after a drop (${theme})`, async ({
      page,
      demoPage,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((mode) => localStorage.setItem('netlab-theme-mode', mode), theme);
      await demoPage.goto('/routing/multi-hop');
      await demoPage.dismissBrief();
      await sendTtl2Ping(page);
      await page.locator('[role="option"][data-event="drop"]').click();
      await expect(page.getByTestId('hop-inspector')).toContainText('TTL');
      const results = await excludingCanvasInternals(new AxeBuilder({ page }))
        .include('[data-testid="lesson-hop-details"]')
        .include('[data-testid="lesson-trace-timeline"]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(results.violations).toEqual([]);
      expect(await undecidedContrastFailures(page, results)).toEqual([]);
    });
  }
});
