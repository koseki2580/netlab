/** REQ-449, REQ-450 — the network-operations lesson's challenges, checked by the netOps model (TC-3123, TC-3124). */
import { describe, expect, it } from 'vitest';
import { FLAP_SEC } from './netOps';
import {
  FEWEST_NTP_DEVICES,
  SHORTEST_SEEN_FLAP_SEC,
  netOpsChallenges,
  type NetOpsChallengeState,
} from './netOpsChallenges';

const START: NetOpsChallengeState = { synced: [], flapSec: FLAP_SEC };

const challenge = (state: Partial<NetOpsChallengeState>, id: string) => {
  const found = netOpsChallenges({ ...START, ...state }).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3123: the network-operations challenges are reached by the settings the model says reach them', () => {
  it('none is reached as the reveal leaves the controls (no NTP, a 40 s flap)', () => {
    expect(netOpsChallenges(START).map((c) => c.reached)).toEqual([false, false]);
  });

  it('poll-sees-flap: a 70 s outage is seen at +60 s; 60 s is missed; 80 s is not the shortest', () => {
    const reached = challenge({ flapSec: 70 }, 'poll-sees-flap');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('learns at +60 s');
    expect(reached.why.en).toContain('A 60 s outage');
    expect(reached.why.ja).toContain('60 秒後');
    expect(challenge({ flapSec: 60 }, 'poll-sees-flap').reached).toBe(false);
    expect(challenge({ flapSec: 80 }, 'poll-sees-flap').reached).toBe(false);
  });

  it('fewest-ntp: NTP on the switch, router and firewall gives the true order; all four is not the fewest; two is not enough', () => {
    const reached = challenge({ synced: ['switch', 'router', 'firewall'] }, 'fewest-ntp');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('sw-core1 +0 s, rtr-edge1 +3.4 s, fw1 +6.1 s, app1 +30 s');
    expect(reached.why.en).toContain('app1’s clock is ±0 s off');
    expect(reached.why.ja).toContain('−95 秒');
    expect(
      challenge({ synced: ['switch', 'router', 'firewall', 'server'] }, 'fewest-ntp').reached,
    ).toBe(false);
    expect(challenge({ synced: ['switch', 'router'] }, 'fewest-ntp').reached).toBe(false);
    expect(challenge({ synced: ['switch', 'router', 'server'] }, 'fewest-ntp').reached).toBe(false);
  });
});

describe('TC-3124: the network-operations challenges ask for estimates whose values are the model’s reaching values', () => {
  it('poll-sees-flap asks for 70 s and names when the next poll lands', () => {
    const estimate = challenge({}, 'poll-sees-flap').estimate;
    expect(SHORTEST_SEEN_FLAP_SEC).toBe(70);
    expect(estimate?.value).toBe(70);
    expect(challenge({ flapSec: estimate!.value }, 'poll-sees-flap').reached).toBe(true);
    expect(estimate?.gap.en).toContain('240 s before');
    expect(estimate?.gap.ja).toContain('60 秒後');
  });

  it('fewest-ntp asks for 3 devices and names the clock that is already right', () => {
    const estimate = challenge({}, 'fewest-ntp').estimate;
    expect(FEWEST_NTP_DEVICES).toBe(3);
    expect(estimate?.value).toBe(3);
    expect(estimate?.tolerance).toBe(0);
    expect(estimate?.gapHigh?.en).toContain('app1 is ±0 s off');
    expect(estimate?.gapLow?.en).toContain('48.1 s');
    expect(estimate?.gapLow?.ja).toContain('48.1 秒');
  });
});
