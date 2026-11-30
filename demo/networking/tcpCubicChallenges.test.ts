/** REQ-449 — the CUBIC and RACK-TLP lesson's challenges (TC-2640). */
import { describe, expect, it } from 'vitest';
import { renoRecovery, windowPackets } from './tcpCubic';
import {
  RTT_MAX_MS,
  RTT_MIN_MS,
  tcpCubicChallenges,
  type TcpCubicChallengeState,
} from './tcpCubicChallenges';

/** The lesson's settings when its controls first appear: 10 Gb/s, 100 ms; SRTT 50 ms, 2 lost. */
const INITIAL: TcpCubicChallengeState = { bps: 10e9, rttMs: 100, srttMs: 50, lost: 2 };

const challenge = (state: TcpCubicChallengeState, id: string) => {
  const found = tcpCubicChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2640: the CUBIC and RACK-TLP challenges are reached only by settings the model says reach them', () => {
  it('no challenge is reached in the lesson’s initial settings', () => {
    expect(tcpCubicChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('reno-first: at 100 Mb/s and 30 ms Reno is back in 3.8 s, CUBIC in 4.2 s', () => {
    const reaching = { ...INITIAL, bps: 100e6, rttMs: 30 };
    expect(challenge(reaching, 'reno-first').reached).toBe(true);
    expect(challenge(reaching, 'reno-first').why.en).toContain('3.8 s');
    expect(challenge(reaching, 'reno-first').why.en).toContain('4.2 s');
    expect(challenge(reaching, 'reno-first').why.ja).toContain('3.8 秒');
    // 40 ms: Reno 6.7 s, CUBIC 6.3 s.
    expect(challenge({ ...INITIAL, bps: 100e6, rttMs: 40 }, 'reno-first').reached).toBe(false);
  });

  it('reno-minute: at 10 Gb/s, 11 ms is the longest round trip that gives Reno under a minute (50.4 s)', () => {
    const reaching = { ...INITIAL, rttMs: 11 };
    expect(challenge(reaching, 'reno-minute').reached).toBe(true);
    expect(challenge(reaching, 'reno-minute').why.en).toContain('50.4 s');
    expect(challenge(reaching, 'reno-minute').why.en).toContain('60.0 s');
    expect(challenge(reaching, 'reno-minute').why.ja).toContain('50.4 秒');
    // 12 ms: exactly 60.0 s, not under a minute.
    expect(challenge({ ...INITIAL, rttMs: 12 }, 'reno-minute').reached).toBe(false);
    // 10 ms (41.7 s) is under a minute but not the longest such round trip.
    expect(challenge({ ...INITIAL, rttMs: 10 }, 'reno-minute').reached).toBe(false);
    // The slider's end is not the answer.
    expect(challenge({ ...INITIAL, rttMs: RTT_MIN_MS }, 'reno-minute').reached).toBe(false);
    // A slower path is not the limit the goal sets.
    expect(challenge({ ...INITIAL, bps: 1e9, rttMs: 34 }, 'reno-minute').reached).toBe(false);
  });

  it('no-head-start: one segment lost at SRTT 400 ms makes the PTO 1,000 ms, the RTO', () => {
    const reaching = { ...INITIAL, srttMs: 400, lost: 1 };
    expect(challenge(reaching, 'no-head-start').reached).toBe(true);
    expect(challenge(reaching, 'no-head-start').why.en).toContain('1000 ms');
    expect(challenge(reaching, 'no-head-start').why.en).toContain('1400 ms');
    // The PTO that reaches the RTO's floor includes the 200 ms, as the calculation shows.
    expect(challenge(reaching, 'no-head-start').why.en).toContain(
      'once the PTO (2 × SRTT + 200 ms for a single segment) reaches',
    );
    expect(challenge(reaching, 'no-head-start').why.ja).toContain(
      'PTO（1 セグメントなら 2 × SRTT + 200 ms）が RTO の下限 1 秒に届くと',
    );
    // 390 ms: the probe fires at 1,370 ms, the timeout at 1,390 ms.
    expect(challenge({ ...INITIAL, srttMs: 390, lost: 1 }, 'no-head-start').reached).toBe(false);
    // Two lost at 500 ms also fire together, but break the SRTT limit.
    expect(challenge({ ...INITIAL, srttMs: 500, lost: 2 }, 'no-head-start').reached).toBe(false);
  });
});

describe('TC-2730: the "longest round trip under a minute" challenge asks for an estimate in ms, the model’s 11 ms', () => {
  it('the estimate is the round trip that reaches the goal, one slider step, and its gap names the square law', () => {
    const est = challenge(INITIAL, 'reno-minute').estimate;
    expect(est).toBeDefined();
    expect(est?.value).toBe(11);
    expect(est?.unit).toEqual({ en: 'ms', ja: 'ms' });
    expect(est?.tolerance).toBe(1);
    // The estimate's value is the setting the existing test reaches it with.
    expect(challenge({ ...INITIAL, rttMs: est?.value ?? 0 }, 'reno-minute').reached).toBe(true);
    expect(renoRecovery(windowPackets(10e9, 11), 11).seconds).toBeLessThan(60);
    expect(renoRecovery(windowPackets(10e9, 12), 12).seconds).toBeGreaterThanOrEqual(60);
    expect(est?.gap.en).toContain('square');
    expect(est?.gap.en).toContain('60.0 s');
    expect(est?.gap.ja).toContain('2 乗');
    // Only the find-the-value challenge asks for one.
    expect(challenge(INITIAL, 'reno-first').estimate).toBeUndefined();
    expect(challenge(INITIAL, 'no-head-start').estimate).toBeUndefined();
  });
});

describe('TC-2820: the round-trip estimate asks for ms within the slider’s range, and explains a short and a long miss differently', () => {
  const est = challenge(INITIAL, 'reno-minute').estimate;
  it('the question names the number, the unit and the slider’s 5–200 ms', () => {
    expect(RTT_MIN_MS).toBe(5);
    expect(RTT_MAX_MS).toBe(200);
    expect(est?.question?.ja).toBe(
      'まず予想：10 Gb/s で、Reno が 1 分未満で戻る最も長い往復時間は何 ms？（スライダーは 5〜200 ms）',
    );
    expect(est?.question?.en).toContain('longest round trip, in ms');
    expect(est?.question?.en).toContain('5 to 200 ms');
  });
  it('a short guess is told the square law (√69, not 69); a long one that 12 ms is already 60.0 s', () => {
    expect(est?.gapLow?.en).toContain('√69 ≈ 8 times shorter, not 69 times');
    expect(est?.gapLow?.ja).toContain('69 分の 1 ではなく √69');
    expect(est?.gapHigh?.en).toContain('at 12 ms it is already exactly 60.0 s');
    expect(est?.gapHigh?.ja).toContain('12 ms ですでにちょうど 60.0 秒');
    for (const g of [est?.gapLow, est?.gapHigh]) {
      expect(g?.en).toContain('11 ms (50.4 s)');
      expect(g?.ja).toContain('11 ms（50.4 秒）');
    }
  });
});
