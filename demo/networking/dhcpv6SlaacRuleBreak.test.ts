import { describe, expect, it } from 'vitest';
import {
  dhcpv6SlaacRuleBreak,
  hostResult,
  prefixAutonomous,
  resolveIgnoringFlags,
} from './dhcpv6SlaacRuleBreak';

describe('TC-3003: a host without DHCPv6, on an M=1 network whose prefix has A=0, has no global address and no DNS', () => {
  const spec = dhcpv6SlaacRuleBreak();

  it('without DHCPv6 under M=1 (A=0), the address is unassigned and DNS none', () => {
    expect(prefixAutonomous('managed')).toBe(false);
    expect(prefixAutonomous('other')).toBe(true);
    expect(hostResult(false)).toEqual({
      address: 'unassigned',
      dns: 'none',
      mode: 'dhcpv6-address',
    });
    expect(resolveIgnoringFlags('other')).toMatchObject({
      address: '2001:db8:30::ff:fe00:a',
      dns: 'none',
    });
    expect(spec.answer).toBe('no-address');
  });

  it('following M=1, the host leases 2001:db8:30::102 with DNS 2001:db8::53', () => {
    expect(hostResult(true)).toEqual({
      address: '2001:db8:30::102',
      dns: '2001:db8::53',
      mode: 'dhcpv6-address',
    });
  });

  it('the texts carry the model results', () => {
    expect(spec.withRule.en).toContain('leases 2001:db8:30::102 with DNS 2001:db8::53');
    expect(spec.withRule.ja).toContain('2001:db8:30::102');
    expect(spec.withoutRule.en).toContain('global address unassigned and DNS server none');
    expect(spec.withoutRule.en).toContain('A=0');
    expect(spec.withoutRule.en).toContain('2001:db8:30::ff:fe00:a');
    expect(spec.withoutRule.ja).toContain('グローバルアドレスが未割り当て、DNS サーバーはなし');
    expect(spec.protects.en).toContain('2001:db8:30::102');
    expect(spec.protects.ja).toContain('2001:db8:30::102');
  });

  it('the rule is stated as advice, not as a requirement', () => {
    expect(spec.rule.en).toContain('advice, not a requirement');
    expect(spec.rule.ja).toContain('助言で義務ではありません');
    expect(spec.question.en).toContain('A=0');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
