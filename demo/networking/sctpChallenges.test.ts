/** REQ-449 — the SCTP lesson's challenges, checked by the failover model (TC-2660). */
import { describe, expect, it } from 'vitest';
import { MESSAGES, RFC_DEFAULTS, type MessageId } from './sctp';
import { sctpChallenges, sctpHolChallenges, type SctpTuning } from './sctpChallenges';

const DEFAULTS: SctpTuning = {
  pathMaxRetrans: RFC_DEFAULTS.pathMaxRetrans,
  rtoMinMs: RFC_DEFAULTS.rtoMinMs,
};

const challenge = (tuning: SctpTuning, id: string) => {
  const found = sctpChallenges(tuning).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2660: the SCTP challenges are reached by the tuning the failover model says reaches them', () => {
  it('none is reached with the RFC defaults (63 s)', () => {
    expect(sctpChallenges(DEFAULTS).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('rto-min-only: RTO.Min 100 ms fails over in 6.3 s; 200 ms takes 12.6 s; lowering Path.Max.Retrans does not count', () => {
    const reached = challenge({ ...DEFAULTS, rtoMinMs: 100 }, 'rto-min-only');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('6.3 s');
    expect(reached.why.en).toContain('12.6 s');
    expect(reached.why.ja).toContain('6.3 秒');
    expect(challenge({ ...DEFAULTS, rtoMinMs: 200 }, 'rto-min-only').reached).toBe(false);
    expect(challenge({ pathMaxRetrans: 1, rtoMinMs: 1000 }, 'rto-min-only').reached).toBe(false);
  });

  it('most-patient: Path.Max.Retrans 2 fails over in 7 s; 3 takes 15 s; 1 is not the largest', () => {
    const reached = challenge({ ...DEFAULTS, pathMaxRetrans: 2 }, 'most-patient');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('7 s');
    expect(reached.why.en).toContain('15 s');
    expect(challenge({ ...DEFAULTS, pathMaxRetrans: 3 }, 'most-patient').reached).toBe(false);
    expect(challenge({ ...DEFAULTS, pathMaxRetrans: 1 }, 'most-patient').reached).toBe(false);
    expect(challenge({ pathMaxRetrans: 2, rtoMinMs: 500 }, 'most-patient').reached).toBe(false);
  });

  it('sub-second: RTO.Min 100 ms with Path.Max.Retrans 2 takes 700 ms; 3 takes 1500 ms; 1 is too few', () => {
    const reached = challenge({ pathMaxRetrans: 2, rtoMinMs: 100 }, 'sub-second');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('700 ms');
    expect(reached.why.en).toContain('1500 ms');
    expect(challenge({ pathMaxRetrans: 3, rtoMinMs: 100 }, 'sub-second').reached).toBe(false);
    expect(challenge({ pathMaxRetrans: 2, rtoMinMs: 200 }, 'sub-second').reached).toBe(false);
    // 600 ms, but only one error allowed.
    expect(challenge({ pathMaxRetrans: 1, rtoMinMs: 200 }, 'sub-second').reached).toBe(false);
  });
});

describe('TC-2742: the SCTP most-patient challenge asks for an estimate, the model’s Path.Max.Retrans 2', () => {
  it('most-patient’s estimate is the value that reaches it; the gap names n + 1 doubling timeouts', () => {
    const estimate = challenge(DEFAULTS, 'most-patient').estimate;
    expect(estimate?.value).toBe(2);
    expect(estimate?.tolerance).toBe(0);
    expect(
      challenge({ ...DEFAULTS, pathMaxRetrans: estimate!.value }, 'most-patient').reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('3 timeouts');
    expect(estimate?.gap.en).toContain('1 + 2 + 4 = 7 s');
    expect(estimate?.gap.en).toContain('15 s');
    expect(estimate?.gap.ja).toContain('1 + 2 + 4 = 7 秒');
    expect(challenge(DEFAULTS, 'rto-min-only').estimate).toBeUndefined();
    expect(challenge(DEFAULTS, 'sub-second').estimate).toBeUndefined();
  });
});

describe('TC-2826: the SCTP estimate says it asks for a Path.Max.Retrans value in the slider’s range; too few and too many are explained apart', () => {
  const est = challenge(DEFAULTS, 'most-patient').estimate!;
  it('the question names the value, the 10 s limit and the slider’s 1–10', () => {
    expect(est.question?.ja).toBe(
      'まず予想：RTO.Min 1 秒のまま、A が 10 秒以内にセカンダリへ移れる最大の Path.Max.Retrans はいくつ？（スライダーは 1〜10）',
    );
    expect(est.question?.en).toContain('largest Path.Max.Retrans');
  });
  it('too few: 1 is 3 s and 2 still fits at 7 s; too many: doubling (9 would fit at 1 s each) and n + 1 timeouts', () => {
    expect(est.gapLow?.en).toContain('1 gives 2 timeouts, 3 s');
    expect(est.gapLow?.en).toContain('1 + 2 + 4 = 7 s');
    expect(est.gapLow?.ja).toContain('3 秒');
    expect(est.gapHigh?.en).toContain('9 errors would fit');
    expect(est.gapHigh?.en).toContain('already means 3 timeouts');
    expect(est.gapHigh?.en).toContain('takes 15 s');
    expect(est.gapHigh?.ja).toContain('9 回まで収まる');
  });
});

/** REQ-738 — the head-of-line part's challenges, checked by the delivery model (TC-3751). */
describe('TC-3751: the head-of-line challenges are reached only by the lost message the delivery model says', () => {
  const hol = (lost: MessageId) =>
    Object.fromEntries(sctpHolChallenges(lost).map((c) => [c.id, c.reached]));
  it('only A3 lets SCTP hand every other message over on time while TCP still holds one back', () => {
    const reachedBy = MESSAGES.map((m) => m.id).filter((id) => hol(id)['tcp-only']);
    expect(reachedBy).toEqual(['A3']);
    const why = sctpHolChallenges('A3').find((c) => c.id === 'tcp-only')!.why.en;
    expect(why).toContain('B3');
  });
  it('only B2 makes SCTP hold back exactly one other message, on stream 2', () => {
    const reachedBy = MESSAGES.map((m) => m.id).filter((id) => hol(id)['one-behind']);
    expect(reachedBy).toEqual(['B2']);
  });
  it('the lesson’s starting loss, A1, reaches neither', () => {
    expect(hol('A1')).toEqual({ 'tcp-only': false, 'one-behind': false });
  });
});
