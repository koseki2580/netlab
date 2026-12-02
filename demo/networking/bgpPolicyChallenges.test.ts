/** REQ-449, REQ-450 — the BGP policy lesson's challenges, checked by the decision process (TC-2964). */
import { describe, expect, it } from 'vitest';
import {
  HIGHEST_WINNING_MED,
  START_EXPLORE,
  bgpPolicyChallenges,
  exploreDecision,
  type BgpExplore,
} from './bgpPolicyChallenges';

const challenge = (change: Partial<BgpExplore>, id: string) => {
  const found = bgpPolicyChallenges({ ...START_EXPLORE, ...change }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2964: the BGP policy challenges are reached by the attributes the decision process says reach them', () => {
  it('none is reached on the explorer’s start (ISP-B wins at router ID)', () => {
    expect(exploreDecision(START_EXPLORE)).toMatchObject({
      winner: 'isp-b',
      decidedBy: 'router-id',
    });
    expect(bgpPolicyChallenges(START_EXPLORE).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('isp-a-highest-med: always-compare-med with MED 20 ties R2 and wins at eBGP over iBGP; 30 loses to R2; 10 is not the highest; off loses to ISP-B', () => {
    const reached = challenge({ alwaysCompareMed: true, ispAMed: 20 }, 'isp-a-highest-med');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('ISP-B drops out at MED');
    expect(reached.why.en).toContain('ISP-A and the path via R2 remain');
    expect(reached.why.en).toContain('“eBGP over iBGP”');
    expect(reached.why.en).toContain('At 30, the path via R2 wins instead');
    expect(reached.why.ja).toContain('30 にすると R2 経由の経路が勝ちます');
    expect(challenge({ alwaysCompareMed: true, ispAMed: 30 }, 'isp-a-highest-med').reached).toBe(
      false,
    );
    expect(challenge({ alwaysCompareMed: true, ispAMed: 10 }, 'isp-a-highest-med').reached).toBe(
      false,
    );
    expect(challenge({ ispAMed: 20 }, 'isp-a-highest-med').reached).toBe(false);
    expect(
      challenge({ alwaysCompareMed: true, ispAMed: 20, ibgpLocalPref: 90 }, 'isp-a-highest-med')
        .reached,
    ).toBe(false);
  });

  it('isp-a-highest-med asks for an estimate whose value is the model’s reaching MED, 20', () => {
    const estimate = challenge({}, 'isp-a-highest-med').estimate;
    expect(estimate?.value).toBe(HIGHEST_WINNING_MED);
    expect(HIGHEST_WINNING_MED).toBe(20);
    expect(
      challenge({ alwaysCompareMed: true, ispAMed: estimate!.value }, 'isp-a-highest-med').reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('always-compare-med');
    expect(estimate?.gap.ja).toContain('同点');
  });

  it('ibgp-by-med: always-compare-med with ISP-A at 30 lets R2’s MED 20 win at MED; LOCAL_PREF 110 does not count; without the option ISP-B wins', () => {
    const reached = challenge({ alwaysCompareMed: true, ispAMed: 30 }, 'ibgp-by-med');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('ISP-A and ISP-B drop out at MED');
    expect(reached.why.en).toContain('at “MED”');
    expect(reached.why.ja).toContain('ISP-A と ISP-B が外れ');
    expect(challenge({ ispAMed: 30 }, 'ibgp-by-med').reached).toBe(false);
    expect(challenge({ ibgpLocalPref: 110 }, 'ibgp-by-med').reached).toBe(false);
  });

  it('settled-by-ebgp: ISP-A at 30 loses to R2 at MED, leaving ISP-B and R2 for eBGP over iBGP; ISP-A at 20 ties and goes on to router ID', () => {
    const reached = challenge({ ispAMed: 30 }, 'settled-by-ebgp');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('ISP-B and the path via R2 remain');
    expect(reached.why.en).toContain('picks ISP-B');
    expect(reached.why.ja).toContain('ISP-B が選ばれます');
    expect(challenge({ ispAMed: 20 }, 'settled-by-ebgp').reached).toBe(false);
    expect(challenge({ ispAMed: 20, alwaysCompareMed: true }, 'settled-by-ebgp').reached).toBe(
      false,
    );
  });
});
