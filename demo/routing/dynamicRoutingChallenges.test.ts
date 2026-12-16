/** REQ-449, REQ-450 — the Dynamic Routing lesson's BGP challenges, checked by the simulator's BGP decision (TC-3128). */
import { describe, expect, it } from 'vitest';
import { buildDynamicRoutingTopology } from './dynamicRoutingNetwork';
import {
  START_R3_LOCAL_PREF,
  dynamicRoutingChallenges,
  smallestLocalPrefViaR3,
} from './dynamicRoutingChallenges';

const topologyFor = (lp: number) =>
  buildDynamicRoutingTopology({ protocol: 'bgp', r3LocalPref: lp });

const challenge = (lp: number, id: string) => {
  const found = dynamicRoutingChallenges(lp, topologyFor).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3128: the Dynamic Routing BGP challenges are reached by the LOCAL_PREF the BGP decision says reaches them', () => {
  it('none is reached at the lesson’s LOCAL_PREF 100 on the R3 session', () => {
    expect(
      dynamicRoutingChallenges(START_R3_LOCAL_PREF, topologyFor).map((c) => c.reached),
    ).toEqual([false, false]);
  });

  it('via-r3: 201 moves R1 to next hop 10.0.13.2; 200 ties and keeps R2; 250 is not the smallest', () => {
    const reached = challenge(201, 'via-r3');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('next hop is now 10.0.13.2');
    expect(reached.why.en).toContain('2.2.2.2 against 3.3.3.3');
    expect(reached.why.ja).toContain('10.0.13.2');
    expect(challenge(200, 'via-r3').reached).toBe(false);
    expect(challenge(250, 'via-r3').reached).toBe(false);
  });

  it('tie: 200 on both keeps R2 by the lower BGP Identifier; 199 is not a tie', () => {
    const reached = challenge(200, 'tie');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('both 2 long');
    expect(reached.why.en).toContain('AS65002 and AS65003 differ');
    expect(reached.why.en).toContain('2.2.2.2 (R2) against 3.3.3.3 (R3)');
    expect(reached.why.en).toContain('next hop stays 10.0.12.2');
    expect(reached.why.ja).toContain('2.2.2.2');
    expect(challenge(199, 'tie').reached).toBe(false);
    expect(challenge(201, 'tie').reached).toBe(false);
  });

  it('the estimate (REQ-450) asks for 201, the LOCAL_PREF that reaches via-r3, and names the tie-break', () => {
    const estimate = challenge(START_R3_LOCAL_PREF, 'via-r3').estimate;
    expect(smallestLocalPrefViaR3(topologyFor)).toBe(201);
    expect(estimate?.value).toBe(201);
    expect(estimate?.tolerance).toBe(0);
    expect(challenge(estimate!.value, 'via-r3').reached).toBe(true);
    expect(estimate?.gapLow?.en).toContain('2.2.2.2');
    expect(estimate?.gapLow?.ja).toContain('2.2.2.2');
    expect(challenge(START_R3_LOCAL_PREF, 'tie').estimate).toBeUndefined();
  });
});
