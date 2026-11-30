/** REQ-449 — the Happy Eyeballs lesson's challenges, checked by the race model (TC-2670). */
import { describe, expect, it } from 'vitest';
import { ATTEMPT_DELAY_MS, happyEyeballs } from './happyEyeballs';
import { happyEyeballsChallenges } from './happyEyeballsChallenges';

const challenge = (delayMs: number, id: string) => {
  const found = happyEyeballsChallenges(delayMs).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2670: the Happy Eyeballs challenges are reached by the delay the model says reaches them', () => {
  it('none is reached at the recommended 250 ms', () => {
    expect(happyEyeballsChallenges(ATTEMPT_DELAY_MS).map((c) => c.reached)).toEqual([false, false]);
  });

  it('keep-slow-v6: at 270 ms the 300 ms IPv6 path wins the tie with IPv4; at 260 ms IPv4 wins at 290 ms; 280 ms is not the shortest', () => {
    const reached = challenge(270, 'keep-slow-v6');
    expect(reached.reached).toBe(true);
    expect(happyEyeballs('v6-slow', 270)).toEqual({ family: 'IPv6', connectedMs: 300 });
    expect(reached.why.en).toContain('270 + 30 = 300 ms');
    expect(reached.why.en).toContain('290 ms');
    expect(reached.why.ja).toContain('290 ms');
    expect(challenge(260, 'keep-slow-v6').reached).toBe(false);
    expect(challenge(280, 'keep-slow-v6').reached).toBe(false);
  });

  it('quick-past-broken: 70 ms connects past dead IPv6 at 100 ms; 80 ms takes 110 ms; 60 ms is not the longest', () => {
    const reached = challenge(70, 'quick-past-broken');
    expect(reached.reached).toBe(true);
    expect(happyEyeballs('v6-broken', 70).connectedMs).toBe(100);
    expect(reached.why.en).toContain('= 100 ms');
    expect(reached.why.en).toContain('110 ms');
    expect(reached.why.en).toContain('IPv4, 100 ms');
    expect(reached.why.ja).toContain('100 ms');
    expect(challenge(80, 'quick-past-broken').reached).toBe(false);
    expect(challenge(60, 'quick-past-broken').reached).toBe(false);
  });
});

describe('TC-2733: the two Happy Eyeballs find-the-delay challenges ask for an estimate in ms, the model’s 270 and 70', () => {
  it('each value is the delay that reaches the goal, within one 10 ms step, and the gap names IPv4’s own round trip', () => {
    const slow = challenge(ATTEMPT_DELAY_MS, 'keep-slow-v6').estimate;
    expect(slow?.value).toBe(270);
    expect(slow?.tolerance).toBe(10);
    expect(slow?.unit.en).toBe('ms');
    expect(challenge(slow?.value ?? 0, 'keep-slow-v6').reached).toBe(true);
    expect(slow?.gap.en).toContain('300 − 30 = 270 ms');
    expect(slow?.gap.ja).toContain('300 − 30 = 270 ms');
    const broken = challenge(ATTEMPT_DELAY_MS, 'quick-past-broken').estimate;
    expect(broken?.value).toBe(70);
    expect(broken?.tolerance).toBe(10);
    expect(challenge(broken?.value ?? 0, 'quick-past-broken').reached).toBe(true);
    expect(broken?.gap.en).toContain('100 − 30 = 70 ms');
    expect(broken?.gap.ja).toContain('100 − 30 = 70 ms');
  });
});

describe('TC-2829: the Happy Eyeballs estimates say which delay in ms they ask for, and a short and a long miss are explained by their own cause', () => {
  const est = (id: string) => challenge(ATTEMPT_DELAY_MS, id).estimate!;
  it('the questions name the delay, the unit and the slider’s 10–500 ms', () => {
    expect(est('keep-slow-v6').question?.ja).toBe(
      'まず予想：IPv6 が遅い（300 ms）とき、それでも IPv6 でつながる最短の待ち時間は何 ms？（スライダーは 10〜500 ms、10 ms 刻み）',
    );
    expect(est('quick-past-broken').question?.ja).toBe(
      'まず予想：IPv6 が黙って届かないとき、100 ms 以内につながる最長の待ち時間は何 ms？（スライダーは 10〜500 ms、10 ms 刻み）',
    );
  });
  it('keep-slow-v6: short lets IPv4 in first (250 ms → 280 ms); long waits for IPv6 within the delay needlessly', () => {
    expect(est('keep-slow-v6').gapLow?.en).toContain('at 250 ms IPv4 is up at 280 ms');
    expect(est('keep-slow-v6').gapHigh?.en).toContain('IPv6 need not answer within the delay');
    expect(est('keep-slow-v6').gapHigh?.ja).toContain('300 − 30 = 270 ms');
  });
  it('quick-past-broken: short misses that exactly 100 ms is allowed; long forgets IPv4’s 30 ms round trip', () => {
    expect(est('quick-past-broken').gapLow?.en).toContain('is exactly 100 ms');
    expect(est('quick-past-broken').gapHigh?.en).toContain('100 − 30 = 70 ms');
  });
});
