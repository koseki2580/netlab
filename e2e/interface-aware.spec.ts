import { expect, test } from './fixtures/harness';

test.use({ viewportPreset: 'desktop' });

/** Lesson-local test ids. */
const IFACE = {
  sender: 'interface-sender',
  destination: 'interface-destination',
  send: 'interface-send',
} as const;

/**
 * REQ-449 — reached by what the engine did with the last send: a packet R1
 * sends out of eth0. R1's own eth0 address is the near miss: R1 keeps it.
 */
test('TC-2891: the challenges show from the start; B → A, not B → R1’s eth0 address, reaches reverse-exit', async ({
  page,
  demoPage,
}) => {
  await demoPage.goto('/simulation/interface-aware');
  // Nothing is sent until the learner predicts and sends (REQ-692).
  const first = page.getByTestId('challenge-reverse-exit');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-reverse-exit-hint')).toHaveCount(0);
  await page.getByTestId('challenge-reverse-exit-hint-button').click();
  await expect(page.getByTestId('challenge-reverse-exit-hint')).toBeVisible();

  // Client B to R1's eth0 address: R1 keeps it, nothing leaves eth0.
  await page.getByTestId(IFACE.sender).selectOption('client-b');
  await page.getByTestId(IFACE.destination).selectOption('192.168.1.1');
  await page.getByTestId('interface-guess-exit-kept').click();
  await page.getByTestId(IFACE.send).click();
  await expect(page.getByTestId('challenge-router-keeps')).toHaveAttribute('data-reached', 'true');
  await expect(first).toHaveAttribute('data-reached', 'false');

  // Client B to Client A: R1 sends it out of eth0.
  await page.getByTestId(IFACE.destination).selectOption('192.168.1.10');
  await page.getByTestId('interface-guess-exit-eth0').click();
  await page.getByTestId(IFACE.send).click();
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-reverse-exit-why')).toContainText(
    'came in on eth1 and left on eth0',
  );
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});
