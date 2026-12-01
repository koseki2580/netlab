import { describe, expect, it } from 'vitest';
import { journey } from './qinq';
import { RULE_BREAK_CUSTOMER, qinqRuleBreak } from './qinqRuleBreak';

describe('TC-2852: without the S-tag pushed at the provider edge, B’s broadcast reaches A’s site too', () => {
  const spec = qinqRuleBreak();

  it('the question asks about B1’s broadcast', () => {
    expect(RULE_BREAK_CUSTOMER).toBe('B');
  });

  it('with the S-tag, B1’s broadcast crosses the core as S-VLAN 200 + C-VLAN 10 (1526 bytes) and reaches B2 only', () => {
    const on = journey('B', 'qinq');
    expect(on.deliveredTo).toEqual(['B2']);
    expect(on.hops[1]!.tags.map((tag) => tag.kind + tag.vid)).toEqual(['S200', 'C10']);
    expect(on.hops[1]!.bytes).toBe(1526);
  });

  it('without it, the frame crosses as C-VLAN 10 alone (1522 bytes) and reaches A2 and B2', () => {
    const off = journey('B', 'shared-vlan');
    expect(off.deliveredTo).toEqual(['A2', 'B2']);
    expect(off.hops[1]!.tags.map((tag) => tag.kind + tag.vid)).toEqual(['C10']);
    expect(off.hops[1]!.bytes).toBe(1522);
    expect(spec.answer).toBe('both');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('S-VLAN 200 + C-VLAN 10 (1,526 bytes)');
    expect(spec.withRule.ja).toContain('B2 だけ');
    expect(spec.withoutRule.en).toContain('C-VLAN 10 alone (1,522 bytes)');
    expect(spec.withoutRule.ja).toContain('A2 と B2');
    expect(spec.protects.en).toContain('S-VLAN 100 and S-VLAN 200');
    expect(spec.protects.ja).toContain('4,094');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
