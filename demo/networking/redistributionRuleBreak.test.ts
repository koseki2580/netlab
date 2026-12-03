import { describe, expect, it } from 'vitest';
import { installedOnlyResult, redistributionRuleBreak } from './redistributionRuleBreak';

describe('TC-2993: redistributing every heard route, not only the installed one, makes the border routers loop', () => {
  const spec = redistributionRuleBreak();

  it('with the rule off, R1 and R2 both inject into OSPF and R1, R2, O1, O2 all loop (R2 → O2 → R2)', () => {
    expect(installedOnlyResult(false)).toEqual({
      pathFromR2: { routers: ['R2', 'O2', 'R2'], hops: 2, loop: true, reached: false },
      looping: ['R1', 'R2', 'O1', 'O2'],
      reaching: [],
      intoOspf: ['R1', 'R2'],
    });
    expect(spec.answer).toBe('loop');
  });

  it('with the rule on, only R1 injects and every router reaches RA; R2 takes 4 hops', () => {
    expect(installedOnlyResult(true)).toEqual({
      pathFromR2: { routers: ['R2', 'O2', 'O1', 'R1', 'RA'], hops: 4, loop: false, reached: true },
      looping: [],
      reaching: ['R1', 'R2', 'O1', 'O2'],
      intoOspf: ['R1'],
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('R2 → O2 → O1 → R1 → RA (4 hops)');
    expect(spec.withRule.en).toContain('4 of 4 routers reach RA');
    expect(spec.withRule.ja).toContain('4 ホップ');
    expect(spec.withoutRule.en).toContain('R2 → O2 → R2');
    expect(spec.withoutRule.en).toContain('4 routers (R1, R2, O1, O2) loop and 0 reaches RA');
    expect(spec.withoutRule.ja).toContain('4 台');
    expect(spec.protects.en).toContain('4-hop detour and 4 routers looping');
    expect(spec.protects.ja).toContain('4 ホップ');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
