import { describe, expect, it } from 'vitest';
import { simulateLease } from './dhcpLease';
import { dhcpLeaseRuleBreak, rebindOutcome } from './dhcpLeaseRuleBreak';

describe('TC-2762: a DHCP client that never rebinds loses its address even with server B up', () => {
  const spec = dhcpLeaseRuleBreak();

  it('with rebinding off, the address is lost at 8 h (28 800 s) after 9 unanswered renewals', () => {
    const off = rebindOutcome(false);
    expect(off.addressLostS).toBe(28_800);
    expect(off.leaseFrom).toBeNull();
    expect(off.events.filter((e) => e.kind === 'renew')).toHaveLength(9);
    expect(off.events.some((e) => e.kind === 'rebind')).toBe(false);
    expect(spec.answer).toBe('lost-at-expiry');
  });

  it('with rebinding on, server B answers at 7 h and the lease runs to 15 h', () => {
    const on = rebindOutcome(true);
    expect(on.addressLostS).toBeNull();
    expect(on.leaseFrom).toBe('B');
    expect(on.events.find((e) => e.kind === 'rebind')).toEqual({
      atS: 25_200,
      kind: 'rebind',
      answeredBy: 'B',
    });
    expect(on.lastLease.expiryS).toBe(54_000);
  });

  it('the default keeps rebinding on', () => {
    expect(simulateLease({ leaseS: 8 * 3600, serverDownS: 3600, serverB: true })).toEqual(
      rebindOutcome(true),
    );
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('9 unicast renewals');
    expect(spec.withRule.en).toContain('at 7 h');
    expect(spec.withRule.en).toContain('runs to 15 h');
    expect(spec.withRule.ja).toContain('15 時間後');
    expect(spec.withoutRule.en).toContain('sends 9 unicast renewals to the dead server A');
    expect(spec.withoutRule.en).toContain('at 8 h');
    expect(spec.withoutRule.ja).toContain('8 時間後');
    expect(spec.protects.en).toContain('lost address at 8 h into a lease running to 15 h');
    expect(spec.protects.ja).toContain('1 時間残ります');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});

describe('TC-2833: the rule-break names rebinding with one term: 再バインド in Japanese', () => {
  const spec = dhcpLeaseRuleBreak();
  const texts = [spec.rule, spec.question, spec.withRule, spec.withoutRule, spec.protects];

  it('every Japanese text says 再バインド, never リバインド or REBINDING', () => {
    const ja = texts.map((text) => text.ja).join('\n');
    expect(ja).not.toContain('リバインド');
    expect(ja).not.toContain('REBINDING');
    expect(spec.rule.ja).toContain('再バインド');
    expect(spec.withRule.ja).toContain('再バインド');
    expect(spec.withoutRule.ja).toContain('再バインド');
  });

  it('English names the REBINDING state once, in the rule', () => {
    const en = texts.map((text) => text.en).join('\n');
    expect(en.match(/REBINDING/g)).toHaveLength(1);
    expect(spec.rule.en).toContain('rebinding (the REBINDING state');
  });
});
