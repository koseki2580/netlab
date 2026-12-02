/**
 * TC-2952: the HTTPS lesson's challenges (REQ-449) are reached only by the
 * handshake the TLS model ran for the client's ALPN offer and the server run
 * the learner pressed.
 */
import { describe, expect, it } from 'vitest';
import { TlsOrchestrator } from '../../src/layers/l5-tls/TlsOrchestrator';
import {
  httpsChallenges,
  httpsHandshakeOptions,
  SERVER_H2_ONLY,
  SERVER_NORMAL,
  type HttpsObservation,
} from './httpsChallenges';

async function run(
  clientAlpn: readonly string[],
  serverAlpn: readonly string[],
): Promise<HttpsObservation> {
  const result = await new TlsOrchestrator().runHandshake(
    httpsHandshakeOptions(clientAlpn, serverAlpn),
  );
  return { clientAlpn, serverAlpn, annotations: result.annotations };
}

const byId = (o: HttpsObservation | null, id: string) =>
  httpsChallenges(o).find((c) => c.id === id)!;

describe('TC-2952: the HTTPS challenges are reached only by the handshake the TLS model ran', () => {
  it('nothing is reached before a run, nor by the page’s default offer (http/1.1)', async () => {
    expect(httpsChallenges(null).map((c) => c.reached)).toEqual([false, false]);
    expect(httpsChallenges(await run(['http/1.1'], SERVER_NORMAL)).map((c) => c.reached)).toEqual([
      false,
      false,
    ]);
  });

  it('agree-h2: offering h2 and http/1.1 completes the handshake with the h2-only server', async () => {
    const reached = byId(await run(['h2', 'http/1.1'], SERVER_H2_ONLY), 'agree-h2');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The client offered h2, http/1.1');
    expect(reached.why.en).toContain('all 8 messages, up to application data');
    expect(reached.why.en).toContain('tls:encrypted-extensions → tls:certificate');
    expect(reached.why.ja).toContain('8 通のメッセージがすべて流れました');
  });

  it('agree-h2 near miss: the default http/1.1 offer gets the alert from the h2-only server', async () => {
    expect(byId(await run(['http/1.1'], SERVER_H2_ONLY), 'agree-h2').reached).toBe(false);
  });

  it('agree-h2 near miss: the same offer completed against the normal server is not this goal', async () => {
    // The normal server accepts only http/1.1, so this run agrees on http/1.1.
    expect(byId(await run(['h2', 'http/1.1'], SERVER_NORMAL), 'agree-h2').reached).toBe(false);
  });

  it('refuse-normal: offering only h2 to the normal server ends with no_application_protocol', async () => {
    const reached = byId(await run(['h2'], SERVER_NORMAL), 'refuse-normal');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The client offered only h2');
    expect(reached.why.en).toContain('The run had 2 messages');
    expect(reached.why.ja).toContain('メッセージは 2 通だけ');
  });

  it('refuse-normal near miss: offering h2 and http/1.1 to the normal server agrees on http/1.1', async () => {
    expect(byId(await run(['h2', 'http/1.1'], SERVER_NORMAL), 'refuse-normal').reached).toBe(false);
  });
});
