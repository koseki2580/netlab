import { describe, expect, it } from 'vitest';
import { http3RuleBreak, http3RunWith, orderResult } from './http3RuleBreak';

describe('TC-3021: with one order for the whole connection, every stream after the loss stalls', () => {
  const spec = http3RuleBreak();

  it('with the rule off, a loss on stream 4 stalls 4, 8 and 12; stream 0 completes', () => {
    expect(orderResult(false)).toEqual({ stalled: ['4', '8', '12'], complete: ['0'] });
    expect(spec.answer).toBe('after-loss');
  });

  it('with the rule on, only stream 4 stalls', () => {
    expect(orderResult(true)).toEqual({ stalled: ['4'], complete: ['0', '8', '12'] });
  });

  it('with the rule off, a loss on stream 0 stalls all four, and no loss stalls none', () => {
    expect(http3RunWith(0n, false).streams.every((s) => s.status === 'stalled')).toBe(true);
    expect(http3RunWith(null, false).streams.every((s) => s.status === 'complete')).toBe(true);
  });

  it('the texts carry the model values', () => {
    expect(spec.withRule.en).toContain('3 of 4 streams (0, 8 and 12) complete');
    expect(spec.withRule.ja).toContain('4 本のうち 3 本');
    expect(spec.withoutRule.en).toContain('streams 4, 8 and 12 wait and only 1 of 4 (0)');
    expect(spec.withoutRule.ja).toContain('4・8・12');
    expect(spec.protects.en).toContain('saves 2 of 4 requests');
    expect(spec.protects.ja).toContain('4 本のうち 2 本');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
