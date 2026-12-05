/** REQ-449, REQ-450 — the site-to-site VPN lesson's challenges, checked by the tunnel model (TC-3093, TC-3094). */
import { describe, expect, it } from 'vitest';
import { ipsecDecision, maxInner, wireguardDecision, wrap } from './vpnTunnel';
import {
  IPSEC_PPPOE_MAX,
  START_SETTINGS,
  vpnTunnelChallenges,
  type VpnSettings,
} from './vpnTunnelChallenges';

const challenge = (settings: VpnSettings, id: string) => {
  const found = vpnTunnelChallenges(settings).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3093: the VPN challenges are reached by the settings the tunnel model says reach them', () => {
  it('none is reached in the lesson’s starting state (10.2.0.20, 1500 B, MTU 1500)', () => {
    expect(vpnTunnelChallenges(START_SETTINGS).map((c) => c.reached)).toEqual([false, false]);
  });

  it('fail-open: 10.4.0.9 bypasses IPsec and has no WireGuard peer; 192.0.2.80 and 10.3.1.7 do not', () => {
    expect(ipsecDecision('10.1.0.10', '10.4.0.9').action).toBe('bypass');
    expect(wireguardDecision('10.4.0.9').action).toBe('no-peer');
    const reached = challenge({ ...START_SETTINGS, dest: '10.4.0.9' }, 'fail-open');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.2.0.0/16, 10.3.0.0/16');
    expect(reached.why.en).toContain('10.0.0.0/8');
    expect(reached.why.ja).toContain('10.4.0.9');
    // Near misses: outside the WireGuard route (both send it in the clear), and a tunnelled site.
    expect(challenge({ ...START_SETTINGS, dest: '192.0.2.80' }, 'fail-open').reached).toBe(false);
    expect(challenge({ ...START_SETTINGS, dest: '10.3.1.7' }, 'fail-open').reached).toBe(false);
  });

  it('ipsec-pppoe-max: 1438 B fits the 1492 path in 1492 B; 1439 B does not; 1438 B at MTU 1500 is not the largest', () => {
    const settings: VpnSettings = { ...START_SETTINGS, inner: 1438, pathMtu: 1492 };
    expect(wrap('ipsec', 1438, 1492).outer).toBe(1492);
    const reached = challenge(settings, 'ipsec-pppoe-max');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1438 + 54 bytes');
    expect(reached.why.en).toContain('= 1492');
    expect(reached.why.en).toContain('would be 1496');
    expect(reached.why.ja).toContain('1438');
    expect(challenge({ ...settings, inner: 1439 }, 'ipsec-pppoe-max').reached).toBe(false);
    expect(challenge({ ...settings, inner: 1437 }, 'ipsec-pppoe-max').reached).toBe(false);
    expect(challenge({ ...settings, pathMtu: 1500 }, 'ipsec-pppoe-max').reached).toBe(false);
  });
});

describe('TC-3094: the VPN find-the-size challenge asks for an estimate whose value is the model’s reaching size', () => {
  it('ipsec-pppoe-max asks for 1438 bytes, the size that reaches it, and names the bytes after the data', () => {
    const estimate = challenge(START_SETTINGS, 'ipsec-pppoe-max').estimate;
    expect(estimate?.value).toBe(maxInner('ipsec', 1492));
    expect(IPSEC_PPPOE_MAX).toBe(1438);
    expect(
      challenge({ ...START_SETTINGS, inner: estimate!.value, pathMtu: 1492 }, 'ipsec-pppoe-max')
        .reached,
    ).toBe(true);
    expect(estimate?.tolerance).toBe(3);
    expect(estimate?.gap.en).toContain('18 after the data');
    expect(estimate?.gap.en).toContain('1492 − 54 = 1438');
    expect(estimate?.gap.en).toContain('gives 1456');
    expect(estimate?.gap.ja).toContain('1492 − 54 = 1438');
  });

  it('only the find-the-value challenge has an estimate', () => {
    expect(
      vpnTunnelChallenges(START_SETTINGS)
        .filter((c) => c.estimate)
        .map((c) => c.id),
    ).toEqual(['ipsec-pppoe-max']);
  });
});
