import { describe, expect, it } from 'vitest';
import { attachedResult, isisRuleBreak } from './isisRuleBreak';

describe('TC-2991: without the IS-IS attached bit, R1 cannot leave its area', () => {
  const spec = isisRuleBreak();

  it('with ATT never set, R1 has 3 routes and no default, its packet stops at R1, and it reaches 3 of 5 LANs', () => {
    expect(attachedResult(false)).toEqual({
      r1ToR5: { reached: false, hops: ['R1'], metric: 0 },
      lansReachedFromR1: 3,
      defaultVia: null,
      r1Routes: 3,
    });
    expect(spec.answer).toBe('stuck');
  });

  it('with ATT, R1 defaults to R2 and reaches R5 by R1 → R2 → R4 → R5 (30), all 5 LANs', () => {
    expect(attachedResult(true)).toEqual({
      r1ToR5: { reached: true, hops: ['R1', 'R2', 'R4', 'R5'], metric: 30 },
      lansReachedFromR1: 5,
      defaultVia: 'R2',
      r1Routes: 4,
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('R1 → R2 → R4 → R5 (metric 30)');
    expect(spec.withRule.en).toContain('5 of the 5 LANs');
    expect(spec.withRule.ja).toContain('メトリック 30');
    expect(spec.withoutRule.en).toContain('3 routes, no default');
    expect(spec.withoutRule.en).toContain('3 of the 5 LANs');
    expect(spec.withoutRule.ja).toContain('経路 3 本');
    expect(spec.protects.en).toContain('2 more LANs');
    expect(spec.protects.ja).toContain('2 つ増えます');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
