import { describe, expect, it } from 'vitest';
import { budget } from './optical';
import { RULE_BREAK_LINK, opticalRuleBreak } from './opticalRuleBreak';

describe('TC-2850: a plan that ignores the optic’s specified range calls a 1 km multimode link comfortable', () => {
  const spec = opticalRuleBreak();

  it('the question’s link is 10GBASE-SR over 1 km of OM3 with a connector at each end', () => {
    expect(RULE_BREAK_LINK).toEqual({ fibre: 'mmf-850', km: 1, connectors: 2 });
  });

  it('with the range rule the link is down by reach, though the light leaves 5 dB of margin', () => {
    const on = budget(RULE_BREAK_LINK);
    expect(on.verdict).toBe('down');
    expect(on.limit).toBe('reach');
    expect(on.marginDb).toBe(5);
  });

  it('without it the same link is up with 5 dB of margin, and the answer says so', () => {
    const off = budget(RULE_BREAK_LINK, { reach: false });
    expect(off.verdict).toBe('comfortable');
    expect(off.limit).toBeNull();
    expect(off.rxDbm).toBe(-5);
    expect(spec.answer).toBe('comfortable');
  });

  it('the default keeps the range rule', () => {
    expect(budget(RULE_BREAK_LINK)).toEqual(budget(RULE_BREAK_LINK, { reach: true }));
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('5.0 dB of margin');
    expect(spec.withRule.en).toContain('3.3 times the 300 m');
    expect(spec.withRule.ja).toContain('3.3 倍');
    expect(spec.withoutRule.en).toContain('up with 5.0 dB of margin');
    expect(spec.withoutRule.ja).toContain('−5.0 dBm');
    expect(spec.protects.en).toContain('2.6 km');
    expect(spec.protects.en).toContain('8.7 times');
    expect(spec.protects.ja).toContain('8.7 倍');
  });

  it('exactly one option is the answer, and the question does not name it', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.question.ja).not.toContain('分散');
  });
});
