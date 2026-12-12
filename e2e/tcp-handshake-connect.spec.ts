import { expect, test } from './fixtures/harness';
import { predictAndSend, runHandshake } from './pages/tcpHandshake';
import { SEL } from './selectors';

/**
 * TC-134 — the handshake lesson completes a handshake.
 *
 * Its SYN — the first of the three segments the whole lesson exists to show —
 * was dropped at the router as "no route". The router in that scenario carries
 * an address on each side and no `staticRoutes`, and nothing derived the routes
 * a router has by virtue of its own interfaces, so it had no route to either of
 * the two subnets it was sitting on.
 */
test.use({ viewportPreset: 'wide' });

test(
  'the TCP lesson reaches ESTABLISHED on both ends',
  { tag: '@smoke' },
  async ({ page, lessonPage }) => {
    await lessonPage.open('/simulation/tcp-handshake');
    await expect(page.getByTestId(SEL.app.root)).toBeVisible();
    await expect(page.getByTestId(SEL.canvas.node).first()).toBeVisible();

    await expect(page.getByTestId(SEL.tcp.clientState)).toContainText('CLOSED');

    await page.getByTestId(SEL.tcp.connect).click();

    // The state badges follow the message on screen (REQ-613): predict and
    // play each of the three in turn before reading the final states.
    await runHandshake(page);

    // Both ends reaching ESTABLISHED means all three segments were delivered:
    // the client's SYN, the server's SYN-ACK, and the client's ACK.
    await expect(page.getByTestId(SEL.tcp.clientState)).toContainText('ESTABLISHED');
    await expect(page.getByTestId(SEL.tcp.serverState)).toContainText('ESTABLISHED');
  },
);

test('TC-2941: playing only the SYN leaves the Server half-open and reaches the first challenge', async ({
  page,
  lessonPage,
}) => {
  await lessonPage.open('/simulation/tcp-handshake');
  await expect(page.getByTestId('challenges')).toHaveCount(0);
  await page.getByTestId(SEL.tcp.connect).click();

  const first = page.getByTestId('challenge-half-open');
  await expect(first).toHaveAttribute('data-reached', 'false');
  await expect(page.getByTestId('challenge-half-open-hint')).toHaveCount(0);
  await page.getByTestId('challenge-half-open-hint-button').click();
  await expect(page.getByTestId('challenge-half-open-hint')).toBeVisible();

  await predictAndSend(page, 1);
  await expect(page.getByTestId(SEL.tcp.serverState)).toContainText('SYN_RECEIVED', {
    timeout: 15000,
  });
  await expect(page.getByTestId(SEL.tcp.clientState)).toContainText('SYN_SENT');
  await expect(first).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenge-half-open-why')).toBeVisible();
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');
});
