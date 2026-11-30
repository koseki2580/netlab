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

  it('l4s-lossless: 10 packets drops nothing with a 2 ms worst delay; 0 packets overflows and halves; 20 is not the smallest', () => {
    const state: L4sState = { scenario: 'l4s', bufferPackets: 10 };
    const reached = challenge(state, 'l4s-lossless');
    expect(reached.reached).toBe(true);
    expect(simulate('l4s', 10).drops).toBe(0);
    expect(simulate('l4s', 0).drops).toBe(24);
    expect(reached.why.en).toContain('2 ms');
    expect(reached.why.ja).toContain('2 ms');
    // Whole packets, and the classic response to the loss.
    expect(reached.why.en).toContain('(24 packets dropped)');
    expect(reached.why.en).toContain('76.6 %');
    expect(reached.why.ja).toContain('半分');
    expect(challenge({ ...state, bufferPackets: 0 }, 'l4s-lossless').reached).toBe(false);
    expect(challenge({ ...state, bufferPackets: 20 }, 'l4s-lossless').reached).toBe(false);
    expect(challenge({ scenario: 'classic-deep', bufferPackets: 10 }, 'l4s-lossless').reached).toBe(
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

describe('TC-2732: the three L4S find-the-buffer challenges ask for an estimate in packets, the model’s 80, 10 and 50', () => {
  it('each value is the buffer that reaches the goal; classic ones within one 10-packet step, the exact L4S one within 2', () => {
    const cases = [
      ['classic-full', 'classic-deep', 80, 10],
      ['l4s-lossless', 'l4s', 10, 2],
      ['classic-short', 'classic-shallow', 50, 10],
    ] as const;
    for (const [id, scenario, value, tolerance] of cases) {
      const est = challenge(INITIAL, id).estimate;
      expect(est?.value).toBe(value);
      expect(est?.tolerance).toBe(tolerance);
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
    // Marks start above 5 packets, but the window grows a round more before they arrive: 10.
    expect(lossless?.gap.en).toContain('5 + 5 = 10 packets');
    expect(lossless?.gap.ja).toContain('5 + 5 = 10 パケット');
    // The answer is exact: one packet less drops, and the threshold alone is not close.
    expect(simulate('l4s', 9).drops).toBeGreaterThan(0);
    expect(Math.abs(5 - lossless!.value)).toBeGreaterThan(lossless!.tolerance);
    const short = challenge(INITIAL, 'classic-short').estimate;
    expect(short?.gap.en).toContain('10 ms');
    expect(short?.gap.en).toContain('12 ms');
    expect(short?.gap.ja).toContain('12 ms');
  });
});

describe('TC-2807: each number in the classic-full explanation sits next to the buffer it belongs to', () => {
  it('80 packets goes with 99.3 % and 16 ms; the 100-packet sentence carries its own 20 ms', () => {
    const why = challenge({ scenario: 'classic-deep', bufferPackets: 80 }, 'classic-full').why;
    expect(simulate('classic-deep', 80).maxDelayMs).toBe(16);
    expect(simulate('classic-deep', 100).maxDelayMs).toBe(20);
    const sentences = (text: string) => text.split(/(?<=\.)\s+|(?<=。)/);
    for (const [text, eighty, hundred] of [
      [why.en, '80 packets', '100 packets'],
      [why.ja, '80 パケット', '100 パケット'],
    ] as const) {
      const withSixteen = sentences(text).filter((s) => s.includes('16 ms'));
      expect(withSixteen).toHaveLength(1);
      expect(withSixteen[0]).toContain(eighty);
      expect(withSixteen[0]).toContain('99.3 %');
      const withHundred = sentences(text).filter((s) => s.includes(hundred));
      expect(withHundred).toHaveLength(1);
      expect(withHundred[0]).toContain('20 ms');
      expect(withHundred[0]).not.toContain('16 ms');
    }
  });
});

describe('TC-2808: every L4S estimate asks its question, and a miss below and a miss above are explained differently', () => {
  const est = (id: string) => challenge(INITIAL, id).estimate!;
  it('each estimate has a question and its own explanation for each direction of miss, in both locales', () => {
    for (const id of ['classic-full', 'l4s-lossless', 'classic-short']) {
      const e = est(id);
      expect(e.question?.en.length).toBeGreaterThan(0);
      expect(e.question?.ja.length).toBeGreaterThan(0);
      expect(e.gapLow?.en).not.toBe(e.gapHigh?.en);
      expect(e.gapLow?.ja).not.toBe(e.gapHigh?.ja);
    }
  });
  it('classic-full: too low misses the halving (70 packets: 98.6 %); too high is the one-round-trip rule (100 packets)', () => {
    const e = est('classic-full');
    expect(e.gapLow?.en).toContain('70 packets');
    expect(e.gapLow?.en).toContain('98.6 %');
    expect(e.gapLow?.ja).toContain('98.6 %');
    expect(e.gapHigh?.en).toContain('100 packets');
    expect(e.gapHigh?.en).toContain('99.3 %');
  });
  it('l4s-lossless: too low misses the round-trip-late marks (5 + 5); too high misses that the queue never passes 10', () => {
    const e = est('l4s-lossless');
    expect(e.gapLow?.en).toContain('5 + 5 = 10 packets');
    expect(e.gapLow?.ja).toContain('5 + 5 = 10 パケット');
    expect(e.gapHigh?.en).toContain('never passes 10 packets');
    expect(e.gapHigh?.ja).toContain('10 パケットを超えません');
  });
  it('classic-short: too low counts the line’s own packets as delay; too high forgets a classic sender fills its buffer (60 packets: 12 ms)', () => {
    const e = est('classic-short');
    expect(e.gapLow?.en).toContain('50 packets');
    expect(e.gapLow?.en).toContain('8 ms');
    expect(e.gapHigh?.en).toContain('12 ms');
    expect(e.gapHigh?.ja).toContain('12 ms');
  });
});
