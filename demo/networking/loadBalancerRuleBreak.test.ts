import { describe, expect, it } from 'vitest';
import { REQUESTS, SERVERS, assign, peakOpen } from './loadBalancer';
import { DEAD, loadBalancerRuleBreak, ruleBreakAssignments } from './loadBalancerRuleBreak';

describe('TC-2933: without a health check, least connections sends most requests to the dead server', () => {
  const spec = loadBalancerRuleBreak();
  const per = (checked: boolean) => {
    const result = ruleBreakAssignments(checked);
    return {
      requests: SERVERS.map((_, s) => result.filter((a) => a.server === s).length),
      failed: result.filter((a) => a.failed).length,
    };
  };

  it('web2 is the dead server', () => {
    expect(DEAD.map((dead, i) => (dead ? SERVERS[i] : null)).filter(Boolean)).toEqual(['web2']);
  });

  it('with the check, web2 is taken out and web1 and web3 share the 12 requests six each, none failing', () => {
    expect(per(true)).toEqual({ requests: [6, 0, 6], failed: 0 });
  });

  it('without it, the dead web2 never holds a connection, so it gets 9 of 12 and all 9 are refused', () => {
    expect(per(false)).toEqual({ requests: [3, 9, 0], failed: 9 });
    expect(spec.answer).toBe('most');
  });

  it('round robin would lose only web2’s turn, 4 of 12', () => {
    expect(
      assign('round-robin', REQUESTS, [true, true, true], DEAD).filter((a) => a.failed),
    ).toHaveLength(4);
  });

  it('the default is unchanged: no request fails and peaks are as before', () => {
    expect(assign('least-connections', REQUESTS).some((a) => a.failed)).toBe(false);
    expect(peakOpen(assign('round-robin', REQUESTS))).toEqual([3, 1, 1]);
    expect(peakOpen(ruleBreakAssignments(false))[1]).toBe(0);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('6 and 6');
    expect(spec.withRule.ja).toContain('失敗は 0 件');
    expect(spec.withoutRule.en).toContain('9 of the 12');
    expect(spec.withoutRule.ja).toContain('12 件のうち 9 件');
    expect(spec.protects.en).toContain('4 of 12');
    expect(spec.protects.ja).toContain('9 件');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
