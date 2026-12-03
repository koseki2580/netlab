import { describe, expect, it } from 'vitest';
import { eigrpRuleBreak, feasibilityResult } from './eigrpRuleBreak';

describe('TC-2990: without the EIGRP feasibility condition, R1 switches to X and traffic loops back', () => {
  const spec = eigrpRuleBreak();

  it('with the condition off, R1 switches to X at once (35, no queries) and traffic loops R1 → X → Y → R1', () => {
    const off = feasibilityResult(false);
    expect(off.failover.state).toBe('passive');
    expect(off.failover.queried).toEqual([]);
    expect(off.failover.newSuccessor).toBe('X');
    expect(off.failover.newDistance).toBe(35);
    expect(off.path).toEqual(['R1', 'X', 'Y', 'R1']);
    expect(off.loops).toBe(true);
    expect(spec.answer).toBe('loop');
  });

  it('with the condition on, R1 queries 3 neighbours and reaches N through C at 36', () => {
    const on = feasibilityResult(true);
    expect(on.failover.state).toBe('active');
    expect(on.failover.queried).toEqual(['C', 'X', 'Y']);
    expect(on.failover.newSuccessor).toBe('C');
    expect(on.failover.newDistance).toBe(36);
    expect(on.path).toEqual(['R1', 'C', 'N']);
    expect(on.loops).toBe(false);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('queries 3 neighbours');
    expect(spec.withRule.en).toContain('C at distance 36');
    expect(spec.withRule.ja).toContain('距離 36');
    expect(spec.withoutRule.en).toContain('(35)');
    expect(spec.withoutRule.en).toContain('R1 → X → Y → R1');
    expect(spec.withoutRule.ja).toContain('R1 → X → Y → R1');
    expect(spec.protects.en).toContain('3 queries');
    expect(spec.protects.en).toContain('X and Y');
    expect(spec.protects.ja).toContain('3 回');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
