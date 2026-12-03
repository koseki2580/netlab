import { describe, expect, it } from 'vitest';
import { dhcpRelayRuleBreak, giaddrResult } from './dhcpRelayRuleBreak';

describe('TC-3002: without giaddr, the relayed DISCOVER reaches the server and nothing is offered', () => {
  const spec = dhcpRelayRuleBreak();

  it('with giaddr left 0.0.0.0, the server has no pool and the PC is offered nothing', () => {
    const off = giaddrResult(false);
    expect(off).toMatchObject({ outcome: 'no-pool', offered: null, pool: null });
    expect(off.packets.map((p) => [p.leg, p.giaddr])).toEqual([
      ['client-to-relay', '0.0.0.0'],
      ['relay-to-server', '0.0.0.0'],
    ]);
    expect(spec.answer).toBe('no-offer');
  });

  it('with giaddr 10.0.20.1, 10.0.20.100 is offered from the 10.0.20.0 pool', () => {
    expect(giaddrResult(true)).toMatchObject({
      outcome: 'offered',
      offered: '10.0.20.100',
      pool: '10.0.20.0',
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('giaddr 10.0.20.1');
    expect(spec.withRule.en).toContain('offers 10.0.20.100');
    expect(spec.withRule.ja).toContain('10.0.20.100 を提示');
    expect(spec.withoutRule.en).toContain('2 packets in all');
    expect(spec.withoutRule.en).toContain('10.0.100.0/24');
    expect(spec.withoutRule.ja).toContain('10.0.100.0/24');
    expect(spec.protects.en).toContain('2 pools for 2 VLANs');
    expect(spec.protects.ja).toContain('10.0.100.1');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
