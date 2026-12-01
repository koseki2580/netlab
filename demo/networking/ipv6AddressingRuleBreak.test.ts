import { describe, expect, it } from 'vitest';
import { canonical } from './ipv6Addressing';
import { AMBIGUOUS, ipv6AddressingRuleBreak, readings } from './ipv6AddressingRuleBreak';

describe('TC-2860: if “::” could appear twice, one spelling would stand for several addresses', () => {
  const spec = ipv6AddressingRuleBreak();

  it('with the rule, 2001:db8::1::1 is rejected: no address at all', () => {
    expect(readings(AMBIGUOUS, true)).toEqual([]);
  });

  it('without it, the same text reads as 3 different addresses, the asked one among them', () => {
    expect(readings(AMBIGUOUS, false).map(canonical)).toEqual([
      '2001:db8:0:1::1',
      '2001:db8::1:0:0:1',
      '2001:db8::1:0:1',
    ]);
    expect(spec.answer).toBe('several');
  });

  it('a text with one “::” reads the same either way', () => {
    expect(readings('2001:db8::1', false)).toEqual(readings('2001:db8::1', true));
    expect(readings('2001:db8::1', true)).toHaveLength(1);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withoutRule.en).toContain('3 different addresses');
    expect(spec.withoutRule.en).toContain('2001:db8:0:1::1');
    expect(spec.withoutRule.ja).toContain('3 つの異なるアドレス');
    expect(spec.withRule.en).toContain('rejected');
    expect(spec.withRule.ja).toContain('受け付けません');
    expect(spec.protects.en).toContain('3 hosts');
    expect(spec.protects.ja).toContain('3 台');
  });

  it('exactly one option is the answer, and the rule does not name it', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.rule.en).not.toContain('3');
  });
});
