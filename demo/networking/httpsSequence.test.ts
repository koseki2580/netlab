import { describe, expect, it } from 'vitest';
import { TlsOrchestrator } from '../../src/layers/l5-tls/TlsOrchestrator';
import { httpsHandshakeOptions, SERVER_H2_ONLY, SERVER_NORMAL } from './httpsChallenges';
import { handshakeArrows, readableByEavesdropper } from './httpsSequence';

async function arrowsFor(server: readonly string[]) {
  const run = await new TlsOrchestrator().runHandshake(httpsHandshakeOptions(['http/1.1'], server));
  return handshakeArrows(run.annotations);
}

// TC-3283: the HTTPS lesson's Client | Server sequence, built from the handshake the simulator ran.
describe('handshakeArrows (TC-3283)', () => {
  it('draws a normal handshake as eight named arrows, locks on all but the two hellos', async () => {
    const arrows = await arrowsFor(SERVER_NORMAL);

    expect(arrows.map((arrow) => arrow.name.en)).toEqual([
      'ClientHello',
      'ServerHello',
      'EncryptedExtensions',
      'Certificate',
      'CertificateVerify',
      'Finished (server)',
      'Finished (client)',
      'Application data: the HTTP request',
    ]);
    expect(arrows.map((arrow) => arrow.from)).toEqual([
      'client',
      'server',
      'server',
      'server',
      'server',
      'server',
      'client',
      'client',
    ]);
    expect(arrows.map((arrow) => arrow.encrypted)).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    // One round trip: ClientHello out, the server's whole flight back.
    expect(arrows.map((arrow) => arrow.firstRoundTrip)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(arrows[0]?.says.en).toContain('http/1.1');
    expect(arrows[2]?.says.en).toContain('http/1.1');
    for (const arrow of arrows) {
      expect(arrow.name.ja.length).toBeGreaterThan(0);
      expect(arrow.says.ja).not.toBe(arrow.says.en);
    }
    expect(readableByEavesdropper(arrows)).toBe('hellos');
  });

  it('draws the ALPN mismatch as ClientHello and an unlocked alert from the server', async () => {
    const arrows = await arrowsFor(SERVER_H2_ONLY);

    expect(arrows.map((arrow) => [arrow.name.en, arrow.from, arrow.encrypted])).toEqual([
      ['ClientHello', 'client', false],
      ['Alert: no_application_protocol', 'server', false],
    ]);
    expect(readableByEavesdropper(arrows)).toBe('all');
  });
});

// TC-3487: each message lists what it carries; the ClientHello leads with the
// readable server_name, and CertificateVerify has a real Ed25519 size (REQ-620).
describe('handshake fields (TC-3487)', () => {
  it('lists server_name first in the ClientHello and a 64-byte Ed25519 CertificateVerify', async () => {
    const run = await new TlsOrchestrator().runHandshake(
      httpsHandshakeOptions(['http/1.1'], SERVER_NORMAL),
    );
    const arrows = handshakeArrows(run.annotations, { serverName: 'www.example.test' });

    const hello = arrows[0]!.fields;
    expect(hello[0]).toMatchObject({ id: 'sni', value: 'www.example.test', key: true });
    expect(hello[0]!.name.en).toContain('server_name');
    expect(hello.map((field) => field.id)).toContain('alpn');

    const verify = arrows.find((arrow) => arrow.kind === 'tls:certificate-verify')!.fields;
    expect(verify.map((field) => field.value)).toEqual(['Ed25519 (0x0807)', '64 bytes']);
  });
});
