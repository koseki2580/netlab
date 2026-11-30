/** REQ-451 — the TSN lesson's breakable rule, the 802.1Qbv guard band (TC-2772, TC-2810). */
import { describe, expect, it } from 'vitest';
import { bound } from './tsn';
import { tsnRuleBreak } from './tsnRuleBreak';

describe('TC-2772, TC-2810: without the guard band, the control frame misses its window and has no bound', () => {
  const spec = tsnRuleBreak();

  it('with the guard band off a whole best-effort frame overruns the 1 µs window, so the next-cycle option is the answer', () => {
    const broken = bound('qbv', 1000, 1, false);
    expect(broken.blockingNs).toBe(12_304);
    expect(broken.missesWindow).toBe(true);
    expect(broken.guardBandNs).toBe(0);
    expect(spec.answer).toBe('cycle');
  });

  it('with the guard band on it waits for nothing', () => {
    const kept = bound('qbv', 1000);
    expect(kept.blockingNs).toBe(0);
    expect(kept.worstPerHopNs).toBe(672);
  });

  it('the question states the window length; the texts carry the model’s numbers', () => {
    expect(spec.question.en).toContain('1 µs');
    expect(spec.question.ja).toContain('1 µs');
    expect(spec.withRule.en).toContain('0.672 µs');
    expect(spec.withRule.ja).toContain('5.376 µs');
    expect(spec.withoutRule.en).toContain('12.304 µs');
    expect(spec.withoutRule.en).toContain('250.672 µs');
    expect(spec.withoutRule.ja).toContain('上限はありません');
    expect(spec.withoutRule.en).toContain('12.976 µs');
    expect(spec.protects.en).toContain('12.304 µs');
    expect(spec.protects.ja).toContain('4.92 %');
  });

  it('exactly one option is the answer, and the rule and question do not name it', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
    expect(`${spec.rule.en} ${spec.question.en}`).not.toContain('250.672');
    expect(`${spec.rule.en} ${spec.question.en}`).not.toContain('no bound');
  });
});
