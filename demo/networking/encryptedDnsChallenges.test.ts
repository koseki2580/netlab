/** REQ-449 — the encrypted-DNS lesson's challenges, checked by the transport model (TC-3112). */
import { describe, expect, it } from 'vitest';
import { encryptedDnsChallenges } from './encryptedDnsChallenges';
import type { Method } from './encryptedDns';

const reached = (used: Method) => encryptedDnsChallenges({ used }).map((c) => c.reached);
const byId = (used: Method, id: string) =>
  encryptedDnsChallenges({ used }).find((c) => c.id === id)!;

describe('TC-3112: the encrypted-DNS challenges are reached only by the method the model says fits', () => {
  it('neither is reached with classic DNS, the initial method', () => {
    expect(reached('do53')).toEqual([false, false]);
  });

  it('private-over-udp: DoQ reaches it; DoT (encrypted, but TCP) and Do53 (UDP, but readable) do not', () => {
    const challenge = byId('doq', 'private-over-udp');
    expect(challenge.reached).toBe(true);
    expect(challenge.why.en).toContain('Over UDP 853 (RFC 9250)');
    expect(challenge.why.en).toContain('Classic DNS used UDP 53');
    expect(challenge.why.ja).toContain('UDP 853（RFC 9250）');
    expect(byId('dot', 'private-over-udp').reached).toBe(false);
    expect(byId('do53', 'private-over-udp').reached).toBe(false);
  });

  it('private-like-the-web: DoH reaches it; DoT and DoQ (own port 853) do not', () => {
    const challenge = byId('doh', 'private-like-the-web');
    expect(challenge.reached).toBe(true);
    expect(challenge.why.en).toContain('TCP 443 (RFC 8484)');
    expect(challenge.why.en).toContain('DNS over TLS on TCP 853');
    expect(byId('dot', 'private-like-the-web').reached).toBe(false);
    expect(byId('doq', 'private-like-the-web').reached).toBe(false);
  });
});
