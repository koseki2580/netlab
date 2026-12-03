import { describe, expect, it } from 'vitest';
import { bgpPolicyRuleBreak, noExportResult } from './bgpPolicyRuleBreak';

describe('TC-2992: without NO_EXPORT being honoured, the customer route leaks to AS65002', () => {
  const spec = bgpPolicyRuleBreak();

  it('with receivers ignoring NO_EXPORT, E2 sends it out once and AS65002 holds it (4 holders)', () => {
    expect(noExportResult(false)).toEqual({
      holders: ['e1', 'c1', 'e2', 'peer'],
      leaked: true,
      sentOut: 1,
    });
    expect(spec.answer).toBe('leak');
  });

  it('with NO_EXPORT honoured, only E1, C1 and E2 hold it and nothing is sent out', () => {
    expect(noExportResult(true)).toEqual({
      holders: ['e1', 'c1', 'e2'],
      leaked: false,
      sentOut: 0,
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('3 routers hold the route (E1, C1, E2)');
    expect(spec.withRule.en).toContain('0 times');
    expect(spec.withRule.ja).toContain('3 台');
    expect(spec.withoutRule.en).toContain('4 routers hold the route (E1, C1, E2, AS65002)');
    expect(spec.withoutRule.en).toContain('1 advertisement');
    expect(spec.withoutRule.ja).toContain('4 台');
    expect(spec.protects.en).toContain('1 outside AS (AS65002)');
    expect(spec.protects.ja).toContain('AS 1 つ');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
