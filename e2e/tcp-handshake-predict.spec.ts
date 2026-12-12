import { expect, test } from './fixtures/harness';
import { predictAndSend } from './pages/tcpHandshake';
import { SEL } from './selectors';

/**
 * REQ-613 — the handshake has one driver: predict both ends, then send the
 * message; an end changes when the message reaches it, and each message shows
 * the numbers it carried.
 */
test.use({ viewportPreset: 'wide', appLocale: 'en' });

const SETTLE = { timeout: 30_000 };

test('TC-3472: Start shows no message and ① waits for a prediction of both ends', async ({
  page,
  lessonPage,
}) => {
  await lessonPage.open('/simulation/tcp-handshake');
  await page.getByTestId(SEL.tcp.connect).click();

  await expect(page.getByTestId('tcp-predict')).toBeVisible();
  // Waiting as long as a whole message takes to travel is the point: nothing
  // may be shown arriving after Start.
  // eslint-disable-next-line netlab/no-fixed-waits-in-e2e -- the wait is the assertion: nothing arrives
  await page.waitForTimeout(3000);
  await expect(page.getByTestId('tcp-client-state-code')).toHaveText('CLOSED');
  await expect(page.getByTestId('tcp-server-state-code')).toHaveText('LISTEN');
  await expect(page.getByTestId('lesson-step-status')).toHaveText(
    'Predict both ends, then press ①.',
  );
  await expect(page.getByTestId(SEL.app.root)).not.toContainText('Delivered');
  await expect(page.getByTestId('step-controls')).toHaveCount(0);

  const first = page.getByTestId('tcp-jump-1');
  await expect(first).toBeDisabled();
  await page.getByTestId('tcp-predict-client').selectOption('SYN_SENT');
  await expect(first).toBeDisabled();
  await page.getByTestId('tcp-predict-server').selectOption('LISTEN');
  await expect(first).toBeEnabled();
  await expect(page.getByTestId('tcp-jump-2')).toBeDisabled();
});

test('TC-3473: each message changes an end on arrival, is judged, and shows its seq and ack', async ({
  page,
  lessonPage,
}) => {
  test.setTimeout(120_000);
  await lessonPage.open('/simulation/tcp-handshake');
  await page.getByTestId(SEL.tcp.connect).click();
  const client = page.getByTestId('tcp-client-state-code');
  const server = page.getByTestId('tcp-server-state-code');

  // A wrong guess for the Server: it is judged wrong once the SYN has arrived.
  await predictAndSend(page, 1, { client: 'SYN_SENT', server: 'LISTEN' });
  await expect(server).toHaveText('SYN_RECEIVED', SETTLE);
  await expect(client).toHaveText('SYN_SENT');
  await expect(page.getByTestId('tcp-verdict-1')).toHaveAttribute('data-correct', 'false');
  await expect(page.getByTestId('lesson-step-status')).toContainText('has reached the Server');
  const syn = await page.getByTestId('tcp-seg-numbers-1').textContent();
  const x = Number(/seq=(\d+) \(x\)/.exec(syn ?? '')?.[1]);
  expect(Number.isFinite(x)).toBe(true);

  await predictAndSend(page, 2);
  await expect(client).toHaveText('ESTABLISHED', SETTLE);
  await expect(server).toHaveText('SYN_RECEIVED');
  await expect(page.getByTestId('tcp-verdict-2')).toHaveAttribute('data-correct', 'true');
  const synAck = (await page.getByTestId('tcp-seg-numbers-2').textContent()) ?? '';
  const y = Number(/seq=(\d+) \(y\)/.exec(synAck)?.[1]);
  expect(synAck).toContain(`ack=${x + 1} (x+1)`);

  await expect(page.getByTestId('step-controls')).toHaveCount(0);
  await predictAndSend(page, 3);
  await expect(server).toHaveText('ESTABLISHED', SETTLE);
  await expect(page.getByTestId('tcp-verdict-3')).toHaveAttribute('data-correct', 'true');
  await expect(page.getByTestId('tcp-seg-numbers-3')).toHaveText(
    `seq=${x + 1} (x+1) ack=${y + 1} (y+1)`,
  );

  // Now, and only now, the hop-by-hop controls, which stay inside one message.
  await expect(page.getByTestId('step-controls')).toBeVisible();
  await expect(page.getByTestId('step-exchange-position')).toHaveCount(0);
});
