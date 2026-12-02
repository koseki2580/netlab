/** REQ-449/450 — the Wi-Fi roaming lesson's challenges, checked by the roaming model (TC-2982). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, DEFAULT_RADIUS_RTT_MS, roamTime } from './wifiRoaming';
import { wifiRoamingChallenges, type RoamingControls } from './wifiRoamingChallenges';

/** The page's starting controls. */
const START: RoamingControls = {
  radiusRttMs: DEFAULT_RADIUS_RTT_MS,
  thresholdDbm: DEFAULT_POLICY.thresholdDbm,
  mode: 'central',
  dstAp: 'AP3',
};
const challenge = (controls: Partial<RoamingControls>, id: string) => {
  const found = wifiRoamingChallenges({ ...START, ...controls }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2982: the Wi-Fi roaming challenges are reached by the settings the roaming model says reach them', () => {
  it('none is reached with the page’s starting controls', () => {
    expect(wifiRoamingChallenges(START).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('radius-budget: 15 ms gives a 140 ms roam; 20 ms gives 180 ms; 10 ms is not the longest', () => {
    expect(roamTime('full-8021x', 15).totalMs).toBe(140);
    const reached = challenge({ radiusRttMs: 15 }, 'radius-budget');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('8 × 15 ms of EAP plus 20 ms');
    expect(reached.why.en).toContain('140 ms');
    expect(reached.why.en).toContain('At 20 ms it would be 180 ms');
    expect(reached.why.ja).toContain('180 ms');
    expect(challenge({ radiusRttMs: 20 }, 'radius-budget').reached).toBe(false);
    expect(challenge({ radiusRttMs: 10 }, 'radius-budget').reached).toBe(false);
  });

  it('radius-budget asks for an estimate of 15 ms, the model’s value, and names the 20 ms of air exchanges', () => {
    const estimate = challenge(START, 'radius-budget').estimate;
    expect(estimate?.value).toBe(15);
    expect(challenge({ radiusRttMs: estimate!.value }, 'radius-budget').reached).toBe(true);
    expect(estimate?.gap.en).toContain('20 ms goes to the frame exchanges');
    expect(estimate?.gap.ja).toContain('16.25 ms');
  });

  it('sticky-client: −85 dBm keeps AP1 until −85.2 dBm at 42 m; −80 dBm roams at 33 m', () => {
    const reached = challenge({ thresholdDbm: -85 }, 'sticky-client');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('at 42 m, at -85.2 dBm');
    expect(reached.why.en).toContain('it roams at 33 m');
    expect(reached.why.ja).toContain('8 dB の差の条件');
    expect(challenge({ thresholdDbm: -80 }, 'sticky-client').reached).toBe(false);
    expect(challenge({ thresholdDbm: -60 }, 'sticky-client').reached).toBe(false);
  });

  it('fewest-links: local switching to AP2 crosses 2 links; local to AP3 crosses 4; central to AP2 crosses 6', () => {
    const reached = challenge({ mode: 'local', dstAp: 'AP2' }, 'fewest-links');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Phone A → AP1 → SW1 → AP2 → Phone B: 2 cable links');
    expect(reached.why.en).toContain('takes 6');
    expect(reached.why.ja).toContain('電話 A → AP1');
    expect(challenge({ mode: 'local', dstAp: 'AP3' }, 'fewest-links').reached).toBe(false);
    expect(challenge({ mode: 'central', dstAp: 'AP2' }, 'fewest-links').reached).toBe(false);
  });
});
