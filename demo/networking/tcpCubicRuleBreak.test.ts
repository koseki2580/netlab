/** REQ-451 — "what if a rule broke?" for the modern congestion control lesson (TC-2764). */
import { describe, expect, it } from 'vitest';
import { shortPath, tcpCubicRuleBreak } from './tcpCubicRuleBreak';

describe('TC-2764: CUBIC without the Reno-friendly region recovers far more slowly than Reno on a short path', () => {
  const spec = tcpCubicRuleBreak();
  it('100 Mb/s, 10 ms: without W_est CUBIC is back after 3.96 s, about 10× Reno’s 415 ms; with it, after 470 ms', () => {
    const off = shortPath(false);
    const on = shortPath(true);
    expect(off.w).toBe(83);
    expect(off.cubic.seconds).toBeCloseTo(3.963, 3);
    expect(off.reno.seconds).toBeCloseTo(0.415, 3);
    expect(on.cubic.seconds).toBeCloseTo(0.4703, 4);
    expect(off.cubic.seconds).toBeGreaterThan(2 * off.reno.seconds);
    expect(on.cubic.seconds).toBeLessThan(2 * on.reno.seconds);
    expect(spec.answer).toBe('much-slower');
  });
  it('the panel’s texts carry the model’s numbers', () => {
    for (const text of [spec.withoutRule.en, spec.withoutRule.ja]) {
      expect(text).toContain('4.0');
      expect(text).toContain('415 ms');
      expect(text).toContain('10');
    }
    for (const text of [spec.withRule.en, spec.withRule.ja]) {
      expect(text).toContain('470 ms');
      expect(text).toContain('415 ms');
    }
    for (const text of [spec.protects.en, spec.protects.ja]) {
      expect(text).toContain('4.0');
      expect(text).toContain('470 ms');
    }
  });
  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
  });
});
