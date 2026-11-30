import { describe, expect, it } from 'vitest';
import { OUTAGE_MS, outage, sctpRuleBreak } from './sctpRuleBreak';

describe('TC-2768: SCTP without RTO doubling gives up on a primary that is only briefly out', () => {
  const spec = sctpRuleBreak();

  it('with the rule off, the primary is marked inactive at 6 s, before the 10-s outage ends', () => {
    const off = outage(false);
    expect(off).toEqual({ errors: 6, inactiveMs: 6000 });
    expect(off.inactiveMs!).toBeLessThan(OUTAGE_MS);
    expect(spec.answer).toBe('dropped-early');
  });

  it('with the rule on, 4 errors (1, 2, 4, 8 s) and the primary is kept', () => {
    expect(outage(true)).toEqual({ errors: 4, inactiveMs: null });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('1, 2, 4, 8 s');
    expect(spec.withRule.en).toContain('4 errors');
    expect(spec.withoutRule.en).toContain(
      '6 s, and A marks inactive a primary that would have worked again 4 s later',
    );
    expect(spec.withoutRule.ja).toContain('6 秒');
    expect(spec.protects.en).toContain('63 s instead of 6 s');
    expect(spec.protects.ja).toContain('63 秒');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
