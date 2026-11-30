/** REQ-449 — the QoS queuing challenges, checked by the token-bucket and link models (TC-2674). */
import { describe, expect, it } from 'vitest';
import { CIR_BPS, customerTraffic, police, runLink, shape } from './qosQueuing';
import { INITIAL_QOS, qosQueuingChallenges, type QosState } from './qosQueuingChallenges';

const challenge = (state: QosState, id: string) => {
  const found = qosQueuingChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};
const traffic = customerTraffic();

describe('TC-2674: the QoS queuing challenges are reached by the settings the models say reach them', () => {
  it('none is reached in the lesson as it opens', () => {
    expect(qosQueuingChallenges(INITIAL_QOS).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('policer-no-drop: 1010 kbit drops nothing, 1000 kbit drops 5; 1020 kbit is not the smallest', () => {
    // 1000 kbit is accepted too (TC-2695); 990 kbit is more than one packet short.
    expect(police(traffic, CIR_BPS, 1_010_000).droppedPackets).toBe(0);
    const reached = challenge({ ...INITIAL_QOS, depthKbit: 1010 }, 'policer-no-drop');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('At 1010 kbit the policer drops 0 of 625 packets');
    expect(reached.why.en).toContain('at 1000 kbit it drops 5');
    expect(reached.why.ja).toContain('1000 kbit では 5 個');
    expect(challenge({ ...INITIAL_QOS, depthKbit: 990 }, 'policer-no-drop').reached).toBe(false);
    expect(challenge({ ...INITIAL_QOS, depthKbit: 1020 }, 'policer-no-drop').reached).toBe(false);
  });

  it('rogue-contained: LLQ holds EF to 2 Mbit/s so bulk keeps 8.0 Mbit/s; unpoliced priority and FIFO do not', () => {
    const state: QosState = { ...INITIAL_QOS, scheduler: 'llq', rogueEf: true };
    const reached = challenge(state, 'rogue-contained');
    expect(reached.reached).toBe(true);
    const link = runLink({ scheduler: 'llq', rogueEf: true });
    expect(reached.why.en).toContain(
      `${Math.round(link.bulk.mbpsDuringTransfer * 10) / 10} Mbit/s`,
    );
    expect(reached.why.en).toContain('8 Mbit/s');
    expect(reached.why.en).toContain(`${link.voice.lossPct} %`);
    expect(
      challenge({ ...state, scheduler: 'priority-unpoliced' }, 'rogue-contained').reached,
    ).toBe(false);
    expect(challenge({ ...state, scheduler: 'fifo' }, 'rogue-contained').reached).toBe(false);
    // Without the wrong marking the goal is not the one asked.
    expect(challenge({ ...state, rogueEf: false }, 'rogue-contained').reached).toBe(false);
  });

  it('shaper-delay: 880 kbit holds at most 24.8 ms, 870 kbit 26.8 ms; 890 kbit is not the smallest', () => {
    expect(shape(traffic, CIR_BPS, 880_000).maxDelayUs).toBe(24_800);
    const reached = challenge({ ...INITIAL_QOS, depthKbit: 880 }, 'shaper-delay');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('the longest hold is 24.8 ms');
    expect(reached.why.en).toContain('at 870 kbit it is 26.8 ms');
    expect(reached.why.en).toContain('125 kbit');
    expect(challenge({ ...INITIAL_QOS, depthKbit: 870 }, 'shaper-delay').reached).toBe(false);
    expect(challenge({ ...INITIAL_QOS, depthKbit: 890 }, 'shaper-delay').reached).toBe(false);
  });
});

describe('TC-2695: the policer challenge accepts the reasoned 1000 kbit — within one packet of the true minimum', () => {
  it('1000 kbit reaches it, the goal names the one-packet tolerance, and why explains the 5 drops', () => {
    expect(police(traffic, CIR_BPS, 1_000_000).droppedPackets).toBe(5);
    const at1000 = challenge({ ...INITIAL_QOS, depthKbit: 1000 }, 'policer-no-drop');
    expect(at1000.reached).toBe(true);
    expect(at1000.goal.en).toContain('12 kbit');
    expect(at1000.goal.ja).toContain('12 kbit');
    expect(at1000.why.en).toContain('99.2 ms');
    expect(at1000.why.en).toContain('At 1000 kbit the policer drops 5 of 625 packets');
    expect(at1000.why.ja).toContain('99.2 ms');
    expect(at1000.why.en).not.toContain('undefined');
  });
});

describe('TC-2734: the two find-the-depth challenges ask for an estimate in kbit, the model’s 1010 and 880', () => {
  it('policer-no-drop: the smallest slider depth that drops nothing, within one 12 kbit packet; the gap names the refill', () => {
    const est = challenge(INITIAL_QOS, 'policer-no-drop').estimate;
    expect(est?.value).toBe(1010);
    expect(est?.tolerance).toBe(12);
    expect(est?.unit.en).toBe('kbit');
    expect(challenge({ ...INITIAL_QOS, depthKbit: 1010 }, 'policer-no-drop').reached).toBe(true);
    expect(police(traffic, CIR_BPS, 1_010_000).droppedPackets).toBe(0);
    expect(police(traffic, CIR_BPS, 1_000_000).droppedPackets).toBeGreaterThan(0);
    // The reasoned 1500 − 500 = 1000 kbit is close.
    expect(Math.abs(1000 - (est?.value ?? 0))).toBeLessThanOrEqual(est?.tolerance ?? 0);
    expect(est?.gap.en).toContain('496 kbit');
    expect(est?.gap.en).toContain('1004 kbit');
    expect(est?.gap.ja).toContain('496 kbit');
  });

  it('shaper-delay: the smallest slider depth holding nothing past 25 ms, within one 10 kbit step; the gap names the refill', () => {
    const est = challenge(INITIAL_QOS, 'shaper-delay').estimate;
    expect(est?.value).toBe(880);
    expect(est?.tolerance).toBe(10);
    expect(challenge({ ...INITIAL_QOS, depthKbit: 880 }, 'shaper-delay').reached).toBe(true);
    expect(est?.gap.en).toContain('125 kbit');
    expect(est?.gap.en).toContain('24.8 ms');
    expect(est?.gap.en).toContain('26.8 ms');
    expect(est?.gap.ja).toContain('24.8 ms');
    expect(challenge(INITIAL_QOS, 'rogue-contained').estimate).toBeUndefined();
  });
});

describe('TC-2832: each QoS estimate names the number it wants and explains a low and a high miss by their own causes', () => {
  it('policer-no-drop asks for the smallest Bc in kbit; low names the 496 kbit refill, high the whole 1500 kbit burst', () => {
    const est = challenge(INITIAL_QOS, 'policer-no-drop').estimate!;
    expect(est.question?.ja).toBe(
      'まず予想：ポリサーが 1 パケットも捨てない、いちばん小さいバケットの深さ（Bc）は何 kbit？',
    );
    expect(est.question?.en).toContain('in kbit');
    expect(est.gapLow?.en).toContain('Below 1004 kbit');
    expect(est.gapLow?.en).toContain('only 496 kbit');
    expect(est.gapHigh?.en).toContain('does not have to hold the whole 1500 kbit burst');
    expect(est.gapHigh?.ja).toContain('1010 kbit');
  });

  it('shaper-delay asks for the smallest Bc under 25 ms; low shows 870 kbit already waits 26.8 ms, high names the 125 kbit queue', () => {
    const est = challenge(INITIAL_QOS, 'shaper-delay').estimate!;
    expect(est.question?.ja).toContain('25 ms より長く待たせない');
    expect(est.question?.ja).toContain('何 kbit？');
    expect(est.gapLow?.en).toContain('870 kbit already holds a packet 26.8 ms');
    expect(est.gapHigh?.en).toContain('may also keep 125 kbit waiting');
    expect(est.gapHigh?.en).toContain('1500 − 500 − 125 = 875 kbit');
  });
});
