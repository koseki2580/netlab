import { expect, test } from './fixtures/harness';
import { predictAndSend, runHandshake } from './pages/tcpHandshake';
import { SEL } from './selectors';

/**
 * REQ-470..472 — the TCP lesson judges its goals on the step the learner
 * stopped on, and after "Disconnect" it teaches the close it shows.
 */
test.use({ viewportPreset: 'wide', appLocale: 'en' });

const SETTLE = { timeout: 30_000 };

test('TC-3171: a goal is reached only on the step shown, not on a state passed through', async ({
  page,
  lessonPage,
}) => {
  test.setTimeout(120_000);
  await lessonPage.open('/simulation/tcp-handshake');
  const client = page.getByTestId('tcp-panel-client-state');
  const server = page.getByTestId('tcp-panel-server-state');
  const halfOpen = page.getByTestId('challenge-half-open');
  const timeWait = page.getByTestId('challenge-time-wait');

  await page.getByTestId(SEL.tcp.connect).click();
  // ① rests at the half-open moment and reaches it; ② rests with the Client connected.
  // (Playing ② through the half-open moment unreached is TC-3170: ② waits for ① here, REQ-613.)
  await predictAndSend(page, 1);
  await expect(server).toHaveText('SYN_RECEIVED', SETTLE);
  await expect(halfOpen).toHaveAttribute('data-reached', 'true');
  await predictAndSend(page, 2);
  await expect(client).toHaveText('ESTABLISHED', SETTLE);
  await expect(server).toHaveText('SYN_RECEIVED');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '1');

  await predictAndSend(page, 3);
  await expect(server).toHaveText('ESTABLISHED', SETTLE);

  await page.getByTestId(SEL.tcp.disconnect).click();
  await expect(page.getByTestId('tcp-jump-4')).toBeVisible();
  await expect(client).toHaveText('ESTABLISHED');
  await expect(server).toHaveText('ESTABLISHED');
  await expect(timeWait).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('tcp-jump-1').click();
  await expect(server).toHaveText('CLOSE_WAIT', SETTLE);
  await page.getByTestId('tcp-jump-2').click();
  await expect(client).toHaveText('FIN_WAIT_2', SETTLE);
  await expect(timeWait).toHaveAttribute('data-reached', 'false');

  await page.getByTestId('tcp-jump-3').click();
  await expect(client).toHaveText('TIME_WAIT', SETTLE);
  await expect(timeWait).toHaveAttribute('data-reached', 'true');
  await expect(page.getByTestId('challenges-count')).toHaveAttribute('data-reached', '2');
});

test('TC-3173: after Disconnect the explainer, the speech bubble and the ARP note teach the close', async ({
  page,
  lessonPage,
}) => {
  test.setTimeout(120_000);
  await lessonPage.open('/simulation/tcp-handshake');
  await page.getByTestId(SEL.tcp.connect).click();
  await runHandshake(page);
  await expect(page.getByTestId('tcp-panel-server-state')).toHaveText('ESTABLISHED', SETTLE);
  await page.getByTestId(SEL.tcp.disconnect).click();

  const gloss = page.getByTestId('tcp-handshake-gloss');
  await expect(page.getByTestId('tcp-jump-1')).toContainText('① FIN');
  await expect(page.getByTestId('tcp-jump-2')).toContainText('② ACK');
  await expect(page.getByTestId('tcp-jump-3')).toContainText('③ FIN');
  await expect(page.getByTestId('tcp-jump-4')).toContainText('④ ACK');
  await expect(gloss).not.toContainText('SYN');
  await expect(page.getByTestId('tcp-next-hint')).toHaveText('Now press ①, ②, ③, ④, in order.');
  await expect(page.getByTestId('lesson-lead')).toContainText('Closing takes four messages');
  await expect(page.getByTestId('tcp-time-wait-why')).toContainText(
    'only a Client that is still waiting can answer it',
  );
  await expect(page.getByTestId('tcp-arp-note')).toContainText(
    'the first FIN asks again on both links; the ACK, FIN and ACK after it do not',
  );

  const speech = page.getByTestId('tcp-speech');
  const said: [string, string, string][] = [
    ['tcp-jump-1', 'I have nothing more to send', 'client'],
    ['tcp-jump-2', 'OK, got that', 'server'],
    ['tcp-jump-3', "I'm finished too", 'server'],
    ['tcp-jump-4', 'OK, goodbye', 'client'],
  ];
  for (const [jump, phrase, speaker] of said) {
    await page.getByTestId(jump).click();
    await expect(speech).toContainText(phrase);
    await expect(speech).toHaveAttribute('data-speaker', speaker);
  }
  await expect(page.getByTestId('tcp-panel-server-state')).toHaveText('CLOSED', SETTLE);
  await page.screenshot({ path: test.info().outputPath('tcp-close.png') });
});
