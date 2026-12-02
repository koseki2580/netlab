/** REQ-449 — The DHCPv6/SLAAC lesson's challenges, checked by its model (TC-2972). */
import { describe, expect, it } from 'vitest';
import { dhcpv6SlaacChallenges, resolveSlaacMode, type SlaacFlags } from './dhcpv6SlaacChallenges';

const challenge = (flags: SlaacFlags, id: string) =>
  dhcpv6SlaacChallenges(flags).find((c) => c.id === id)!;

describe('TC-2972: the DHCPv6/SLAAC challenges are reached only by the RA flags the model says reach them', () => {
  it('none is reached in the lesson’s initial state (M=1): the address comes from the DHCPv6 pool', () => {
    expect(resolveSlaacMode('managed').address).toMatch(/^2001:db8:30::10[0-9a-f]$/);
    expect(dhcpv6SlaacChallenges('managed').map((c) => [c.id, c.reached])).toEqual([
      ['dns-without-lease', false],
      ['no-dhcpv6', false],
    ]);
  });

  it('M=0 O=1 gives a SLAAC address plus DNS 2001:db8::53; M=0 O=0 has no DNS', () => {
    const reached = challenge('other', 'dns-without-lease');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('builds 2001:db8:30::ff:fe00:a');
    expect(reached.why.en).toContain('DNS 2001:db8::53');
    expect(reached.why.ja).toContain('2001:db8:30::ff:fe00:a');
    expect(challenge('slaac', 'dns-without-lease').reached).toBe(false);
  });

  it('M=0 O=0 configures 2001:db8:30::ff:fe00:a with no DHCPv6; M=0 O=1 still asks DHCPv6 for DNS', () => {
    const reached = challenge('slaac', 'no-dhcpv6');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('giving 2001:db8:30::ff:fe00:a');
    expect(reached.why.ja).toContain('2001:db8:30::ff:fe00:a');
    expect(challenge('other', 'no-dhcpv6').reached).toBe(false);
  });
});
