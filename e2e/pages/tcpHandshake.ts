import type { Page } from '@playwright/test';

/** What each end is once ① SYN, ② SYN-ACK, ③ ACK has arrived (RFC 9293 §3.3.2). */
export const HANDSHAKE_AFTER = [
  { client: 'SYN_SENT', server: 'SYN_RECEIVED' },
  { client: 'ESTABLISHED', server: 'SYN_RECEIVED' },
  { client: 'ESTABLISHED', server: 'ESTABLISHED' },
] as const;

/**
 * Predict both ends for handshake message `n` (1, 2 or 3), then press it
 * (REQ-613): the lesson sends a message only once both ends are predicted.
 * Without `prediction` the right answer is picked.
 */
export async function predictAndSend(
  page: Page,
  n: 1 | 2 | 3,
  prediction: { client: string; server: string } = HANDSHAKE_AFTER[n - 1]!,
): Promise<void> {
  await page.getByTestId('tcp-predict-client').selectOption(prediction.client);
  await page.getByTestId('tcp-predict-server').selectOption(prediction.server);
  await page.getByTestId(`tcp-jump-${n}`).click();
}

/** Predict and send the whole handshake, each message after the one before has arrived. */
export async function runHandshake(page: Page): Promise<void> {
  for (const n of [1, 2, 3] as const) {
    await predictAndSend(page, n);
    await page.getByTestId(`tcp-verdict-${n}`).waitFor({ timeout: 30_000 });
  }
}
