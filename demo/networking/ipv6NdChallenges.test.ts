/** REQ-449/450 — The IPv6 ND lesson's challenges and estimate, checked by its model (TC-2974). */
import { describe, expect, it } from 'vitest';
import { lessonScenario, nudTimeline } from './ipv6Nd';
import { ND_MACS, ipv6NdChallenges, type Ipv6NdChallengeState } from './ipv6NdChallenges';

/** The lesson's controls when the lab first appears. */
const INITIAL: Ipv6NdChallengeState = { bGone: true, step: 0, mac: ND_MACS[0] };

const challenge = (state: Partial<Ipv6NdChallengeState>, id: string) =>
  ipv6NdChallenges({ ...INITIAL, ...state }).find((c) => c.id === id)!;

const goneEvents = nudTimeline(lessonScenario(true));
const deletedStep = goneEvents.findIndex((e) => e.kind === 'deleted');

describe('TC-2974: the IPv6 ND challenges are reached only by settings the ND model says reach them', () => {
  it('none is reached in the lesson’s initial state', () => {
    expect(ipv6NdChallenges(INITIAL).map((c) => [c.id, c.reached])).toEqual([
      ['when-given-up', false],
      ['ul-bit-cleared', false],
      ['duplicate-at-group', false],
    ]);
  });

  it('the deletion at 48 s reaches the first; the last probe at 47 s and the B-stays timeline do not', () => {
    expect(goneEvents[deletedStep]!.atMs).toBe(48_000);
    const reached = challenge({ step: deletedStep }, 'when-given-up');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('40 + 5 + 3 × 1 = 48 s');
    expect(reached.why.ja).toContain('48 秒に消えます');
    expect(goneEvents[deletedStep - 1]!.kind).toBe('ns-unicast');
    expect(goneEvents[deletedStep - 1]!.atMs).toBe(47_000);
    expect(challenge({ step: deletedStep - 1 }, 'when-given-up').reached).toBe(false);
    expect(challenge({ bGone: false, step: deletedStep }, 'when-given-up').reached).toBe(false);
  });

  it('its estimate is the model’s deletion time, 48 s, within one RetransTimer', () => {
    const { estimate } = challenge({}, 'when-given-up');
    expect(estimate?.value).toBe(goneEvents[deletedStep]!.atMs / 1000);
    expect(estimate?.value).toBe(48);
    expect(estimate?.tolerance).toBe(1);
    expect(estimate?.unit.ja).toBe('秒');
    expect(estimate?.gapLow?.en).toContain('35 s');
  });

  it('02:00:5e:10:00:01 flips 0x02 to 0x00; 3c:22:fb:7a:01:9c goes up to 0x3e', () => {
    const reached = challenge({ mac: ND_MACS[1] }, 'ul-bit-cleared');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('0x02 becomes 0x00');
    expect(reached.why.en).toContain('interface ID is 0:5eff:fe10:1');
    expect(reached.why.ja).toContain('0x00');
    expect(challenge({ mac: ND_MACS[2] }, 'ul-bit-cleared').reached).toBe(false);
  });

  it('3c:22:fb:7a:01:9c, the address node C holds, probes ff02::1:ff7a:19c and finds the duplicate; another MAC does not', () => {
    const reached = challenge({ mac: ND_MACS[2] }, 'duplicate-at-group');
    expect(reached.reached).toBe(true);
    expect(reached.goal.en).toContain('node C');
    expect(reached.goal.ja).toContain('ノード C');
    expect(reached.why.en).toContain('ff02::1:ff7a:19c');
    expect(reached.why.en).toContain('7a:01:9c');
    expect(challenge({ mac: ND_MACS[0] }, 'duplicate-at-group').reached).toBe(false);
    expect(challenge({ mac: ND_MACS[1] }, 'duplicate-at-group').reached).toBe(false);
  });
});
