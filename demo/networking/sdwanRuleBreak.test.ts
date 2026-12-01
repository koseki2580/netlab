import { describe, expect, it } from 'vitest';
import { PERIODS, POLICIES, UPLINKS, choose, meets } from './sdwan';
import { RUSH_PERIOD, sdwanRuleBreak } from './sdwanRuleBreak';

describe('TC-2931: SD-WAN without its SLA check keeps voice and video on the congested internet line in the rush', () => {
  const spec = sdwanRuleBreak();
  const chosen = (check: boolean) => POLICIES.map((policy) => choose(policy, RUSH_PERIOD, check));
  const missing = (check: boolean) =>
    POLICIES.filter(
      (policy) =>
        !meets(
          UPLINKS.find((l) => l.id === choose(policy, RUSH_PERIOD, check))!.samples[RUSH_PERIOD]!,
          policy,
        ),
    ).map((policy) => policy.id);

  it('the question is about 18:00, the rush', () => {
    expect(RUSH_PERIOD).toBe(1);
  });

  it('with the check, voice uses LTE, video MPLS, backup the internet, and none misses its needs', () => {
    expect(chosen(true)).toEqual(['lte', 'mpls', 'internet']);
    expect(missing(true)).toEqual([]);
  });

  it('without it, all three ride the cheapest line and voice and video miss their needs', () => {
    expect(chosen(false)).toEqual(['internet', 'internet', 'internet']);
    expect(missing(false)).toEqual(['voice', 'video']);
    expect(spec.answer).toBe('voice-video');
  });

  it('the default is unchanged, and the cheapest line meets every policy in the other three periods', () => {
    for (let period = 0; period < PERIODS; period += 1)
      for (const policy of POLICIES)
        expect(choose(policy, period)).toBe(choose(policy, period, true));
    const fine = Array.from({ length: PERIODS }, (_, p) => p).filter((p) =>
      POLICIES.every((policy) =>
        meets(UPLINKS.find((l) => l.id === 'internet')!.samples[p]!, policy),
      ),
    );
    expect(fine).toEqual([0, 2, 3]);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('LTE');
    expect(spec.withRule.ja).toContain('MPLS');
    expect(spec.withoutRule.en).toContain('jitter 40 > 30 ms');
    expect(spec.withoutRule.en).toContain('loss 3 > 0.5 %');
    expect(spec.withoutRule.ja).toContain('3 つのうち 2 つ');
    expect(spec.withoutRule.ja).toContain('揺らぎ 40 ms が上限 30 ms を超過');
    expect(spec.protects.en).toContain('3 of the 4');
    expect(spec.protects.ja).toContain('4 つの時点のうち 3 つ');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
