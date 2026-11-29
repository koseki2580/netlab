import { describe, expect, it } from 'vitest';
import { bfdDetector, outage } from './bfd';
import { OSPF_DEFAULT, bfdRuleBreak } from './bfdRuleBreak';

describe('TC-2763: if OSPF ignores BFD going down, traffic waits for the 40-s dead timer', () => {
  const spec = bfdRuleBreak();
  const bfd = bfdDetector(300, 3);

  it('with the notice ignored, BFD 300 ms × 3 loses 40,200 packets, as plain OSPF does', () => {
    expect(outage(bfd, 0, OSPF_DEFAULT)).toEqual({
      detectMs: 40_000,
      outageMs: 40_200,
      lostPackets: 40_200,
    });
    expect(outage(OSPF_DEFAULT, 0).lostPackets).toBe(40_200);
    expect(spec.answer).toBe('as-without-bfd');
  });

  it('with the notice, the outage is 1,100 ms and 1,100 packets are lost', () => {
    expect(outage(bfd, 0)).toEqual({ detectMs: 900, outageMs: 1_100, lostPackets: 1_100 });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('after 900 ms');
    expect(spec.withRule.en).toContain('1,100 packets lost');
    expect(spec.withRule.ja).toContain('1,100 個');
    expect(spec.withoutRule.en).toContain('at 40 s');
    expect(spec.withoutRule.en).toContain('40,200 packets are lost');
    expect(spec.withoutRule.ja).toContain('40.2 秒');
    expect(spec.protects.en).toContain('between 1,100 and 40,200 packets');
    expect(spec.protects.ja).toContain('40,200 個');
  });

  it('follows the lesson’s own timers: BFD 50 ms × 3 still loses 40,200 with the notice ignored', () => {
    const fast = bfdRuleBreak({ intervalMs: 50, multiplier: 3 });
    expect(fast.withRule.en).toContain('350 packets lost');
    expect(fast.withoutRule.en).toContain('40,200 packets are lost');
    expect(fast.answer).toBe('as-without-bfd');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
