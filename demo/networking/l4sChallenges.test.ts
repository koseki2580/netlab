/** REQ-449 — the L4S lesson's challenges, checked by the bottleneck model (TC-2666). */
import { describe, expect, it } from 'vitest';
import { BUFFER, simulate } from './l4s';
import { l4sChallenges, type L4sState } from './l4sChallenges';

const challenge = (state: L4sState, id: string) => {
  const found = l4sChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

const INITIAL: L4sState = { scenario: 'classic-deep', bufferPackets: BUFFER['classic-deep'] };

describe('TC-2666: the L4S challenges are reached by the sender and buffer the model says reach them', () => {
  it('none is reached on the first shown sender, nor on any sender with its own buffer', () => {
    expect(l4sChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
    for (const scenario of ['classic-shallow', 'l4s'] as const) {
      const own = l4sChallenges({ scenario, bufferPackets: BUFFER[scenario] });
      expect(own.map((c) => c.reached)).toEqual([false, false, false]);
    }
  });

  it('classic-full: 80 packets keeps a classic line 99.3 % used; 70 packets gives 98.6 %; 90 is not the smallest', () => {
    const state: L4sState = { scenario: 'classic-deep', bufferPackets: 80 };
    const reached = challenge(state, 'classic-full');
    expect(reached.reached).toBe(true);
    expect(simulate('classic-deep', 80).utilisationPct).toBe(99.3);
    expect(reached.why.en).toContain('99.3 %');
    expect(reached.why.en).toContain('98.6 %');
    expect(reached.why.en).toContain(`${simulate('classic-deep', 80).maxDelayMs} ms`);
    expect(reached.why.ja).toContain('99.3 %');
    expect(challenge({ ...state, bufferPackets: 70 }, 'classic-full').reached).toBe(false);
    expect(challenge({ ...state, bufferPackets: 90 }, 'classic-full').reached).toBe(false);
    expect(challenge({ scenario: 'l4s', bufferPackets: 80 }, 'classic-full').reached).toBe(false);
  });

  it('l4s-lossless: 20 packets drops nothing with a 2.8 ms worst delay; 10 packets overflows and halves; 30 is not the smallest', () => {
    const state: L4sState = { scenario: 'l4s', bufferPackets: 20 };
    const reached = challenge(state, 'l4s-lossless');
    expect(reached.reached).toBe(true);
    expect(simulate('l4s', 20).drops).toBe(0);
    expect(simulate('l4s', 10).drops).toBe(14);
    expect(reached.why.en).toContain('2.8 ms');
    expect(reached.why.ja).toContain('2.8 ms');
    // Whole packets, and the classic response to the loss.
    expect(reached.why.en).toContain('(14 packets dropped)');
    expect(reached.why.en).toContain('83.9 %');
    expect(reached.why.ja).toContain('半分');
    expect(challenge({ ...state, bufferPackets: 10 }, 'l4s-lossless').reached).toBe(false);
    expect(challenge({ ...state, bufferPackets: 30 }, 'l4s-lossless').reached).toBe(false);
    expect(challenge({ scenario: 'classic-deep', bufferPackets: 20 }, 'l4s-lossless').reached).toBe(
      false,
    );
  });

  it('classic-short: 50 packets keeps a classic worst delay at 10 ms with 95.8 % used; 60 packets reaches 12 ms', () => {
    const state: L4sState = { scenario: 'classic-shallow', bufferPackets: 50 };
    const reached = challenge(state, 'classic-short');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10 ms');
    expect(reached.why.en).toContain('12 ms');
    expect(reached.why.en).toContain('95.8 %');
    expect(reached.why.ja).toContain('95.8 %');
    expect(challenge({ ...state, bufferPackets: 60 }, 'classic-short').reached).toBe(false);
    expect(challenge({ ...state, bufferPackets: 40 }, 'classic-short').reached).toBe(false);
    expect(challenge({ scenario: 'l4s', bufferPackets: 50 }, 'classic-short').reached).toBe(false);
  });
});

describe('TC-2732: the three L4S find-the-buffer challenges ask for an estimate in packets, the model’s 80, 20 and 50', () => {
  it('each value is the buffer that reaches the goal, within one 10-packet step', () => {
    const cases = [
      ['classic-full', 'classic-deep', 80],
      ['l4s-lossless', 'l4s', 20],
      ['classic-short', 'classic-shallow', 50],
    ] as const;
    for (const [id, scenario, value] of cases) {
      const est = challenge(INITIAL, id).estimate;
      expect(est?.value).toBe(value);
      expect(est?.tolerance).toBe(10);
      expect(est?.unit.en).toBe('packets');
      expect(challenge({ scenario, bufferPackets: value }, id).reached).toBe(true);
    }
  });

  it('each gap names the term a naive estimate misses, with the model’s numbers', () => {
    const full = challenge(INITIAL, 'classic-full').estimate;
    // The one-round-trip rule (100 packets) is for 100 %; 99 % allows a short dip.
    expect(full?.gap.en).toContain('100 packets');
    expect(full?.gap.en).toContain('99.3 %');
    expect(full?.gap.en).toContain('98.6 %');
    expect(full?.gap.ja).toContain('99.3 %');
    const lossless = challenge(INITIAL, 'l4s-lossless').estimate;
    // Marks start above 5 packets, but the queue settles at 14 where the back-off equals the growth.
    expect(lossless?.gap.en).toContain('14 packets');
    expect(lossless?.gap.en).toContain('5 packets');
    expect(lossless?.gap.ja).toContain('14 パケット');
    const short = challenge(INITIAL, 'classic-short').estimate;
    expect(short?.gap.en).toContain('10 ms');
    expect(short?.gap.en).toContain('12 ms');
    expect(short?.gap.ja).toContain('12 ms');
  });
});
