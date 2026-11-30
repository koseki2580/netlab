/** REQ-449 — the BFD lesson's challenges, checked by the detection model (TC-2668). */
import { describe, expect, it } from 'vitest';
import { bfdDetector, outage } from './bfd';
import { START_TIMERS, bfdChallenges, type BfdTimers } from './bfdChallenges';

const challenge = (timers: BfdTimers, id: string) => {
  const found = bfdChallenges(timers).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2668: the BFD challenges are reached by the timers the model says reach them', () => {
  it('none is reached on the starting 300 ms × 3', () => {
    expect(bfdChallenges(START_TIMERS).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('loss-limit: 100 ms × 3 loses 500 packets; 150 ms × 3 loses 650; 50 ms is not the longest', () => {
    const timers: BfdTimers = { intervalMs: 100, multiplier: 3 };
    const reached = challenge(timers, 'loss-limit');
    expect(reached.reached).toBe(true);
    expect(outage(bfdDetector(100, 3), 0).lostPackets).toBe(500);
    expect(reached.why.en).toContain('500 ms');
    expect(reached.why.en).toContain('500 packets');
    expect(reached.why.en).toContain('650');
    expect(reached.why.ja).toContain('500 パケット');
    expect(challenge({ ...timers, intervalMs: 150 }, 'loss-limit').reached).toBe(false);
    expect(challenge({ ...timers, intervalMs: 50 }, 'loss-limit').reached).toBe(false);
    expect(challenge({ intervalMs: 100, multiplier: 2 }, 'loss-limit').reached).toBe(false);
  });

  it('same-detection: 450 ms × 2 also detects in 900 ms; 400 ms × 2 does not, nor 300 ms × 3 itself', () => {
    const reached = challenge({ intervalMs: 450, multiplier: 2 }, 'same-detection');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('900 ms');
    expect(reached.why.en).toContain('2 missed packets');
    expect(reached.why.ja).toContain('900 ms');
    expect(challenge({ intervalMs: 400, multiplier: 2 }, 'same-detection').reached).toBe(false);
    expect(challenge(START_TIMERS, 'same-detection').reached).toBe(false);
  });

  it('patient-quick: 200 ms × 5 detects in 1000 ms at 5 packets a second; 250 ms takes 1250 ms; 150 ms is not the fewest', () => {
    const timers: BfdTimers = { intervalMs: 200, multiplier: 5 };
    const reached = challenge(timers, 'patient-quick');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1000 ms');
    expect(reached.why.en).toContain('5 BFD packets a second');
    expect(reached.why.en).toContain('1250 ms');
    expect(reached.why.ja).toContain('1250 ms');
    expect(challenge({ ...timers, intervalMs: 250 }, 'patient-quick').reached).toBe(false);
    expect(challenge({ ...timers, intervalMs: 150 }, 'patient-quick').reached).toBe(false);
    expect(challenge({ intervalMs: 200, multiplier: 4 }, 'patient-quick').reached).toBe(false);
  });
});

describe('TC-2696: at the slider’s longest interval no explanation prints a missing value', () => {
  it('1000 ms × 3 and 1000 ms × 5 name no "undefined" and no interval past the slider', () => {
    for (const multiplier of [3, 5]) {
      for (const c of bfdChallenges({ intervalMs: 1000, multiplier })) {
        expect(c.why.en).not.toContain('undefined');
        expect(c.why.ja).not.toContain('undefined');
        expect(c.why.en).not.toContain('1050 ms');
        expect(c.why.ja).not.toContain('1050 ms');
      }
    }
  });
});

describe('TC-2750: the BFD find-the-interval challenges ask for an estimate whose value is the model’s reaching interval', () => {
  const estimateOf = (id: string) => challenge(START_TIMERS, id).estimate;

  it('loss-limit asks for 100 ms, the interval that reaches it, and names the recompute time', () => {
    const estimate = estimateOf('loss-limit');
    expect(estimate?.value).toBe(100);
    expect(estimate?.unit.en).toBe('ms');
    expect(challenge({ intervalMs: estimate!.value, multiplier: 3 }, 'loss-limit').reached).toBe(
      true,
    );
    expect(estimate?.gap.en).toContain('200 ms');
    expect(estimate?.gap.ja).toContain('200 ms');
  });

  it('patient-quick asks for 200 ms, the interval that reaches it, and names the worst case', () => {
    const estimate = estimateOf('patient-quick');
    expect(estimate?.value).toBe(200);
    expect(challenge({ intervalMs: estimate!.value, multiplier: 5 }, 'patient-quick').reached).toBe(
      true,
    );
    expect(estimate?.gap.en).toContain('1250 ms');
    expect(estimate?.gap.ja).toContain('1250 ms');
  });

  it('same-detection makes a product happen, so it asks for no estimate', () => {
    expect(estimateOf('same-detection')).toBeUndefined();
  });
});

describe('TC-2822: the BFD estimates say which interval they ask for, and a short or long miss is explained by its own cause', () => {
  const est = (id: string) => challenge(START_TIMERS, id).estimate;
  it('both questions ask for the longest interval in ms and give the slider’s 50–1000 ms range', () => {
    expect(est('loss-limit')?.question?.ja).toBe(
      'まず予想：倍数 3 のまま、失われるパケットを 500 以下にできる最も長い送信間隔は何 ms？（スライダーは 50〜1000 ms、50 ms 刻み）',
    );
    expect(est('patient-quick')?.question?.ja).toBe(
      'まず予想：倍数 5 で、1 秒以内に気づける最も長い送信間隔は何 ms？（スライダーは 50〜1000 ms、50 ms 刻み）',
    );
    expect(est('loss-limit')?.question?.en).toContain('longest interval, in ms');
  });
  it('loss-limit: too long forgets the 200 ms recompute (500 / 3 ≈ 167); too short misses that exactly 500 packets is allowed', () => {
    expect(est('loss-limit')?.gapHigh?.en).toContain('500 / 3 ≈ 167 ms');
    expect(est('loss-limit')?.gapHigh?.ja).toContain('200 ms を忘れると');
    expect(est('loss-limit')?.gapLow?.en).toContain('is 500 ms, exactly 500 packets');
    expect(est('loss-limit')?.gapLow?.ja).toContain('ちょうど 500 パケット');
  });
  it('patient-quick: too short sends more packets than needed (5 a second at 200 ms); too long keeps the 250 ms gap', () => {
    expect(est('patient-quick')?.gapLow?.en).toContain('5 a second at 200 ms');
    expect(est('patient-quick')?.gapLow?.ja).toContain('毎秒 5 パケット');
    expect(est('patient-quick')?.gapHigh).toBeUndefined();
    expect(est('patient-quick')?.gap.en).toContain('250 ms');
  });
});
