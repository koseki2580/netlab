import { describe, expect, it } from 'vitest';
import { RULE_BREAK_DEMANDS, ponRuleBreak, totalMbps, upstream } from './ponRuleBreak';

describe('TC-2851: ONUs that ignore the OLT’s grants collide, and far less of the upstream gets through', () => {
  const spec = ponRuleBreak();

  it('the question’s demands are the upstream view’s default: 8, 0.5, 4 and 6 Gb/s', () => {
    expect(RULE_BREAK_DEMANDS).toEqual([8000, 500, 4000, 6000]);
  });

  it('with grants the bursts follow one another and 9.95 Gb/s gets through', () => {
    const on = upstream(RULE_BREAK_DEMANDS, true);
    expect(on.map((b) => b.deliveredMbps)).toEqual([3151.09, 500, 3151.09, 3151.09]);
    expect(on.every((b, i) => i === 0 || b.startUs >= on[i - 1]!.endUs)).toBe(true);
    expect(totalMbps(on)).toBe(9953.27);
  });

  it('without grants every burst starts at 0 µs; only ONU1’s last 25.1 µs is clear, 2 Gb/s in all', () => {
    const off = upstream(RULE_BREAK_DEMANDS, false);
    expect(off.every((b) => b.startUs === 0)).toBe(true);
    expect(off.map((b) => b.endUs)).toEqual([100.47, 6.28, 50.23, 75.35]);
    expect(off.map((b) => b.deliveredMbps)).toEqual([2000, 0, 0, 0]);
    expect(totalMbps(off)).toBe(2000);
    expect(spec.answer).toBe('collide');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('9.95 Gb/s');
    expect(spec.withRule.ja).toContain('3.15 Gb/s');
    expect(spec.withoutRule.en).toContain('2.00 Gb/s');
    expect(spec.withoutRule.en).toContain('75.4 µs to 100.5 µs');
    expect(spec.withoutRule.ja).toContain('2.00 Gb/s');
    expect(spec.protects.en).toContain('18.50 Gb/s');
    expect(spec.protects.ja).toContain('9.95 Gb/s');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
