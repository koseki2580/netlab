/** REQ-451 — the TSN lesson's breakable rule, the 802.1Qbv guard band (TC-2772). */
import { describe, expect, it } from 'vitest';
import { bound } from './tsn';
import { tsnRuleBreak } from './tsnRuleBreak';

describe('TC-2772: without the guard band, 802.1Qbv falls back to the strict-priority worst case', () => {
  const spec = tsnRuleBreak();

  it('with the guard band off the control frame waits behind a whole best-effort frame', () => {
    const broken = bound('qbv', 1000, 1, false);
    expect(broken.blockingNs).toBe(12_304);
    expect(broken.worstPerHopNs).toBe(12_976);
    expect(broken.guardBandNs).toBe(0);
    expect(broken.worstPerHopNs).toBe(bound('priority', 1000).worstPerHopNs);
    expect(spec.answer).toBe('overrun');
  });

  it('with the guard band on it waits for nothing', () => {
    const kept = bound('qbv', 1000);
    expect(kept.blockingNs).toBe(0);
    expect(kept.worstPerHopNs).toBe(672);
    expect(kept.worstPerHopNs).not.toBe(12_976);
  });

  it('the texts carry the model’s numbers', () => {
    expect(spec.withRule.en).toContain('0.672 µs');
    expect(spec.withRule.ja).toContain('5.376 µs');
    expect(spec.withoutRule.en).toContain('12.976 µs');
    expect(spec.withoutRule.ja).toContain('103.808 µs');
    expect(spec.protects.en).toContain('12.304 µs');
    expect(spec.protects.ja).toContain('4.92 %');
  });

  it('exactly one option is the answer, and the rule and question do not name it', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
    expect(`${spec.rule.en} ${spec.question.en}`).not.toContain('12.976');
  });
});
