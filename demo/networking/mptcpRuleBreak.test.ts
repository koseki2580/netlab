import { describe, expect, it } from 'vitest';
import { RULE_SUBFLOWS, mptcpRuleBreak, ruleShares } from './mptcpRuleBreak';

describe('TC-2862: without coupled congestion control, four subflows take 80 % of a shared bottleneck', () => {
  const spec = mptcpRuleBreak();

  it('with the rule (LIA), the 4 subflows together get 15 of 30 Mbit/s: 50 %', () => {
    expect(RULE_SUBFLOWS).toBe(4);
    const on = ruleShares(true);
    expect([on.mptcpPct, on.mptcpMbps, on.tcpMbps]).toEqual([50, 15, 15]);
  });

  it('without it, they get 24 Mbit/s (80 %) and the TCP flow 6 Mbit/s', () => {
    const off = ruleShares(false);
    expect([off.mptcpPct, off.mptcpMbps, off.tcpMbps]).toEqual([80, 24, 6]);
    expect(spec.answer).toBe('four-fifths');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('15 Mbit/s (50 %)');
    expect(spec.withoutRule.en).toContain('24 Mbit/s (80 %)');
    expect(spec.withoutRule.en).toContain('6 Mbit/s');
    expect(spec.withoutRule.ja).toContain('24 Mbit/s（80 %）');
    expect(spec.protects.en).toContain('15 Mbit/s');
    expect(spec.protects.ja).toContain('6 Mbit/s');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
