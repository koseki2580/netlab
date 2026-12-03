import { describe, expect, it } from 'vitest';
import { marginResult, wifiRoamingRuleBreak } from './wifiRoamingRuleBreak';

describe('TC-3012: without the roam margin, the phone ping-pongs between APs at each cell edge', () => {
  const spec = wifiRoamingRuleBreak();

  it('with the margin off, 14 roams, 6 of them back, 3640 ms of silence', () => {
    const off = marginResult(false);
    expect(off.roams).toHaveLength(14);
    expect(off.bounces).toBe(6);
    expect(off.gapMs).toBe(3640);
    expect(off.breaks).toBe(14);
    expect(off.packetsLost).toBe(182);
    expect(spec.answer).toBe('ping-pong');
  });

  it('with the margin on, 2 roams at 29 m and 64 m, none back', () => {
    const on = marginResult(true);
    expect(on.roams.map((roam) => roam.atM)).toEqual([29, 64]);
    expect(on.bounces).toBe(0);
    expect(on.gapMs).toBe(520);
    expect(on.packetsLost).toBe(26);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('roams 2 times, at 29 m and 64 m');
    expect(spec.withRule.en).toContain('520 ms of silence');
    expect(spec.withRule.ja).toContain('520 ms');
    expect(spec.withoutRule.en).toContain('roams 14 times');
    expect(spec.withoutRule.en).toContain('6 of them going back');
    expect(spec.withoutRule.en).toContain('3640 ms of silence and about 182 voice packets');
    expect(spec.withoutRule.ja).toContain('14 回ローミング');
    expect(spec.withoutRule.ja).toContain('3640 ms');
    expect(spec.protects.en).toContain('saves 12 roams and 3120 ms');
    expect(spec.protects.ja).toContain('3120 ms');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
