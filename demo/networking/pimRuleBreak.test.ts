import { describe, expect, it } from 'vitest';
import { pimRuleBreak, switchCopies, switchSummary } from './pimRuleBreak';

describe('TC-3000: without the RPF check, R5 and R7 hand every packet over twice at the switch', () => {
  const spec = pimRuleBreak();

  it('with the check off, 5 copies of each packet reach the hosts, 2 each at R5 and R7', () => {
    expect(switchSummary(false)).toEqual({ total: 5, doubled: ['R5', 'R7'], dropped: 0 });
    expect(switchCopies('R3', false).map((row) => [row.receiver, row.copies])).toEqual([
      ['R5', 2],
      ['R6', 1],
      ['R7', 2],
    ]);
    expect(spec.answer).toBe('duplicates');
  });

  it('with the check on, each receiver gets one copy and the 2 shared-tree copies are dropped', () => {
    expect(switchSummary(true)).toEqual({ total: 3, doubled: [], dropped: 2 });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('3 times in all');
    expect(spec.withRule.en).toContain('2 copies');
    expect(spec.withRule.ja).toContain('3 回');
    expect(spec.withoutRule.en).toContain('5 times: R5 and R7');
    expect(spec.withoutRule.ja).toContain('5 回届きます。R5 と R7');
    expect(spec.protects.en).toContain('removes 2 duplicate copies');
    expect(spec.protects.ja).toContain('2 つ取り除く');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
