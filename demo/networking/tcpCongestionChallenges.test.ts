/**
 * TC-3138: the TCP congestion lesson's "try it" challenges (REQ-449, REQ-450)
 * are reached only by what the lesson's sender model does with the learner's
 * initial ssthresh and lost round, and the halving challenge's estimate is the
 * round that model reaches it in.
 */
import { describe, expect, it } from 'vitest';
import { runCongestionTry, TRY_DEFAULTS } from '../simulation/tcpCongestionTry';
import { EARLIEST_HALVE_ROUND, tcpCongestionChallenges } from './tcpCongestionChallenges';

const byId = (challenges: ReturnType<typeof tcpCongestionChallenges>, id: string) =>
  challenges.find((c) => c.id === id)!;

describe('TC-3138: the congestion try-it challenges follow the sender model', () => {
  it('none is reached with the panel’s first settings (ssthresh 8000 B, loss in round 4)', () => {
    expect(tcpCongestionChallenges(TRY_DEFAULTS).map((c) => [c.id, c.reached])).toEqual([
      ['late-timeout', false],
      ['halve-to-8000', false],
    ]);
    // The default loss is found by fast retransmit, with ssthresh 4000 B.
    expect(runCongestionTry(TRY_DEFAULTS)[3]).toMatchObject({
      outcome: 'fast-retransmit',
      ssthreshAfter: 4000,
    });
  });

  it('late-timeout: ssthresh 2000 B keeps round 3 at 3 segments, so 2 duplicate ACKs and a timeout', () => {
    const c = byId(tcpCongestionChallenges({ ssthresh: 2000, lossRound: 3 }), 'late-timeout');
    expect(c.reached).toBe(true);
    expect(c.why.en).toContain('cwnd was 3552 B, so only 3 segments went out');
    expect(c.why.en).toContain('only 2 duplicate ACKs came back');
    expect(c.why.en).toContain('max(3000 ÷ 2, 2 × 1000) = 2000 B');
    expect(c.why.ja).toContain('重複 ACK も 2 個しか返りません');
  });

  it('late-timeout near misses: ssthresh 3000 B gives round 3 four segments (fast retransmit); a round-1 loss times out but is too early', () => {
    expect(
      byId(tcpCongestionChallenges({ ssthresh: 3000, lossRound: 3 }), 'late-timeout').reached,
    ).toBe(false);
    expect(runCongestionTry({ ssthresh: 3000, lossRound: 3 })[2]?.outcome).toBe('fast-retransmit');
    expect(runCongestionTry({ ssthresh: 8000, lossRound: 1 })[0]?.outcome).toBe('timeout');
    expect(
      byId(tcpCongestionChallenges({ ssthresh: 8000, lossRound: 1 }), 'late-timeout').reached,
    ).toBe(false);
  });

  it('halve-to-8000: ssthresh 16000 B and a loss in round 4 put 16 segments in flight', () => {
    const c = byId(tcpCongestionChallenges({ ssthresh: 16000, lossRound: 4 }), 'halve-to-8000');
    expect(c.reached).toBe(true);
    expect(c.why.en).toContain('max(16000 ÷ 2, 2 × 1000) = 8000 B');
    expect(c.why.en).toContain('(2, 4, 8, 16)');
    expect(c.why.ja).toContain('16 セグメントが送信中');
  });

  it('halve-to-8000 near misses: ssthresh 12000 B reaches 8000 B only in round 8; 16000 B in round 3 gives 4000 B', () => {
    expect(runCongestionTry({ ssthresh: 12000, lossRound: 8 })[7]).toMatchObject({
      outcome: 'fast-retransmit',
      ssthreshAfter: 8000,
    });
    expect(
      byId(tcpCongestionChallenges({ ssthresh: 12000, lossRound: 8 }), 'halve-to-8000').reached,
    ).toBe(false);
    expect(
      byId(tcpCongestionChallenges({ ssthresh: 16000, lossRound: 3 }), 'halve-to-8000').reached,
    ).toBe(false);
  });

  it('the estimate is the model’s earliest round, 4, the round of the reaching setting', () => {
    const est = byId(tcpCongestionChallenges(TRY_DEFAULTS), 'halve-to-8000').estimate!;
    expect(est.value).toBe(EARLIEST_HALVE_ROUND);
    expect(EARLIEST_HALVE_ROUND).toBe(4);
    expect(est.tolerance).toBe(0);
    expect(est.gapLow?.en).toContain('16 segments in flight, not 8');
    expect(est.gapHigh?.en).toContain('16000 B or more');
  });
});
