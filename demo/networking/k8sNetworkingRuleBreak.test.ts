import { describe, expect, it } from 'vitest';
import { k8sNetworkingRuleBreak, replyMatches, viaClusterIp } from './k8sNetworkingRuleBreak';

describe('TC-2770: without conntrack reverse-NAT, a ClusterIP reply matches no connection', () => {
  const spec = k8sNetworkingRuleBreak();

  it('with the rule off, the reply comes from 10.244.2.7:8080, not the ClusterIP, and is rejected', () => {
    const off = viaClusterIp(false);
    expect(off.delivered).toBe(true);
    expect(off.reply).toMatchObject({ src: '10.244.2.7', srcPort: 8080 });
    expect(replyMatches(off)).toBe(false);
    expect(off.hops.some((hop) => hop.change === 'reverse')).toBe(false);
    expect(spec.answer).toBe('rejected');
  });

  it('with the rule on, the reply comes from 10.96.0.10:80 and matches', () => {
    const on = viaClusterIp(true);
    expect(on.reply).toMatchObject({ src: '10.96.0.10', srcPort: 80 });
    expect(replyMatches(on)).toBe(true);
  });

  it('the texts carry the model addresses', () => {
    expect(spec.withoutRule.en).toContain('10.244.2.7:8080');
    expect(spec.withoutRule.ja).toContain('10.244.2.7:8080');
    expect(spec.withRule.en).toContain('10.96.0.10:80');
    expect(spec.protects.en).toContain('10.96.0.10:80');
    expect(spec.protects.ja).toContain('10.96.0.10:80');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
  });
});
