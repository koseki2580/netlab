import { expect, test } from './fixtures/harness';
import { predictAndSend } from './pages/tcpHandshake';

/**
 * TC-LESSON-TCP-STATES — the handshake states follow the step the learner is on.
 *
 * Learners pressed 「TCP で接続」 and saw both ends ESTABLISHED while the step
 * log was still on the SYN's ARP hops. The states are now derived from the
 * hops revealed so far, and stepping walks SYN → SYN-ACK → ACK in order.
 */
const TID = {
  connect: 'tcp-connect',
  clientCode: 'tcp-client-state-code',
  serverCode: 'tcp-server-state-code',
};

test.use({ viewportPreset: 'wide' });

test(
  'stepping the handshake changes each side only when a segment reaches it',
  { tag: '@smoke' },
  async ({ page, lessonPage }) => {
    await lessonPage.open('/simulation/tcp-handshake');
    await page.getByTestId(TID.connect).click();

    const client = page.getByTestId(TID.clientCode);
    const server = page.getByTestId(TID.serverCode);

    // Connected in the engine, but nothing has been shown yet.
    await expect(client).toHaveText('CLOSED');
    await expect(server).toHaveText('LISTEN');

    // The SYN: the server changes once it has arrived; the client is not yet connected.
    await predictAndSend(page, 1);
    await expect(server).toHaveText('SYN_RECEIVED', { timeout: 30_000 });
    await expect(client).toHaveText('SYN_SENT');

    await predictAndSend(page, 2);
    await expect(client).toHaveText('ESTABLISHED', { timeout: 30_000 });
    await expect(server).toHaveText('SYN_RECEIVED');

    // Once all three have been watched, the hop-by-hop controls step one message.
    await predictAndSend(page, 3);
    await expect(server).toHaveText('ESTABLISHED', { timeout: 30_000 });
    await expect(client).toHaveText('ESTABLISHED');
    await page.getByTestId('tcp-jump-1').click();
    await expect(server).toHaveText('SYN_RECEIVED', { timeout: 30_000 });
    // Started over, the SYN is walked hop by hop: the Server changes only at its last hop.
    await page.getByTestId('step-controls').locator('button').filter({ hasText: '⟳' }).click();
    await lessonPage.stepOnce();
    await expect(client).toHaveText('SYN_SENT');
    await expect(server).toHaveText('LISTEN');
    await lessonPage.stepToEnd();
    await expect(lessonPage.next).toBeDisabled();
    await expect(server).toHaveText('SYN_RECEIVED');
    await expect(client).toHaveText('SYN_SENT');
  },
);
