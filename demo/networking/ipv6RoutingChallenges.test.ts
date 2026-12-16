/** REQ-449 — The IPv6 routing lesson's challenges, checked against the computed routes (TC-2976). */
import { describe, expect, it } from 'vitest';
import {
  ipv6RoutingChallenges,
  ipv6RoutingLeft,
  ipv6RoutingQuestion,
  ipv6RoutingTopology,
  ipv6RoutingWhy,
  type Ipv6RoutingChallengeState,
} from './ipv6RoutingChallenges';

const INITIAL: Ipv6RoutingChallengeState = { r1r2Failed: false, r1r3Failed: false };

const challenge = (state: Partial<Ipv6RoutingChallengeState>, id: string) =>
  ipv6RoutingChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

describe('TC-2976: the IPv6 routing challenges are reached only by the link failures the protocols say reach them', () => {
  it('none is reached with every link up', () => {
    expect(ipv6RoutingChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['single-path-keeps-bgp', false],
      ['bgp-gone-ospf-stays', false],
    ]);
  });

  it('the R1–R3 link down leaves one next hop (via R2) and the MP-BGP route; R1–R2 down loses BGP', () => {
    const reached = challenge({ r1r3Failed: true }, 'single-path-keeps-bgp');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('only 2001:db8:12::2 is left of the 2 equal-cost next hops');
    expect(reached.why.en).toContain('via 2001:db8:12::2');
    expect(reached.why.ja).toContain('2001:db8:12::2');
    expect(challenge({ r1r2Failed: true }, 'single-path-keeps-bgp').reached).toBe(false);
  });

  it('the R1–R2 link down withdraws the BGP route and OSPFv3 goes via R3; both links down leaves no OSPFv3 route', () => {
    const reached = challenge({ r1r2Failed: true }, 'bgp-gone-ospf-stays');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('now via 2001:db8:13::2');
    expect(reached.why.ja).toContain('2001:db8:13::2 経由');
    expect(challenge({ r1r2Failed: true, r1r3Failed: true }, 'bgp-gone-ospf-stays').reached).toBe(
      false,
    );
  });

  it('the new R1–R3 failure is optional: the lesson’s one-argument network is unchanged', () => {
    expect(ipv6RoutingTopology(true).routeTables).toEqual(
      ipv6RoutingTopology(true, false).routeTables,
    );
  });
});

describe('TC-3550: what R1 has left after each failure, read from the route tables (REQ-645)', () => {
  it('R1–R2 down leaves the OSPFv3 route only; R1–R3 down leaves both', () => {
    expect(ipv6RoutingLeft(INITIAL)).toBe('both');
    expect(ipv6RoutingLeft({ r1r2Failed: true, r1r3Failed: false })).toBe('ospf-only');
    expect(ipv6RoutingLeft({ r1r2Failed: false, r1r3Failed: true })).toBe('both');
    expect(ipv6RoutingLeft({ r1r2Failed: true, r1r3Failed: true })).toBe('none');
  });

  it('answers the question only once the link has failed, and says why', () => {
    expect(ipv6RoutingQuestion(false).answer).toBeUndefined();
    expect(ipv6RoutingQuestion(true).answer).toBe('ospf-only');
    for (const text of [ipv6RoutingWhy().en, ipv6RoutingWhy().ja]) {
      expect(text).toContain('2001:db8:13::2');
      expect(text).toContain('2001:db8:12::2');
    }
  });
});
