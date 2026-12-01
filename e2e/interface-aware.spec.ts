import { expect, test } from './fixtures/harness';

test.use({ viewportPreset: 'desktop' });

/** Lesson-local test ids. */
const IFACE = {
  sendAb: 'interface-send-ab',
  sendBa: 'interface-send-ba',
} as const;

/**
 * REQ-449 — the challenge is reached by what the engine did: B → A leaves R1
 * by the interface the page's own A → B came in on.
 */
test('TC-2891: after the page’s first send, sending B → A reaches the challenge', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/simulation/interface-aware');
  // The page sends A → B by itself when it opens.
  const first = page.getByTestId('challenge-reverse-exit');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-reverse-exit-hint')).toHaveCount(0);
  await page.getByTestId('challenge-reverse-exit-hint-button').click();
  await expect(page.getByTestId('challenge-reverse-exit-hint')).toBeVisible();
  // A → B again leaves by the same interface as before.
  await page.getByTestId(IFACE.sendAb).click();
  await expect(first).toHaveAttribute('data-reached', 'false');
  await page.getByTestId(IFACE.sendBa).click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-reverse-exit-why')).toContainText(
    'came in on eth1 and left on eth0',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
