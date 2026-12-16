import { describe, expect, it } from 'vitest';
import { counterResult, telemetryRuleBreak, wrapSeconds } from './telemetryRuleBreak';

describe('TC-3023: a 32-bit octet counter on a 1 Gbit/s link makes the five-minute poll read far too low', () => {
  const spec = telemetryRuleBreak();

  it('with the rule off, the poll reads 9.2 % and 2 %; the 10-second stream still peaks at 100 % with no wrong reading', () => {
    expect(counterResult(32)).toEqual({ poll: [9.2, 2], streamPeak: 100, streamWrong: 0 });
    expect(spec.answer).toBe('poll-low');
  });

  it('with the rule on, the poll reads 20.7 % and 13.5 %', () => {
    expect(counterResult(64)).toEqual({ poll: [20.7, 13.5], streamPeak: 100, streamWrong: 0 });
  });

  it('the counter wraps in about 229 s at 15 % and 34.4 s at full speed', () => {
    expect(Math.round(wrapSeconds(0.15))).toBe(229);
    expect(Math.round(wrapSeconds(1) * 10) / 10).toBe(34.4);
  });

  it('the texts carry the model values', () => {
    expect(spec.withRule.en).toContain('20.7 %, 13.5 %');
    expect(spec.withoutRule.en).toContain('the poll reads 9.2 %, 2 %');
    expect(spec.withoutRule.en).toContain('every 229 s');
    expect(spec.withoutRule.ja).toContain('34.4 秒');
    expect(spec.protects.en).toContain('9.2 % instead of 20.7 %');
    expect(spec.protects.ja).toContain('20.7 % ではなく 9.2 %');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});

describe('TC-3634: the 64-bit octet counter starts above 20 Mbit/s (RFC 2863 §3.1.6)', () => {
  it('the rule and its reason name 20 Mbit/s, and not the threshold of packet counters', () => {
    const { rule, protects } = telemetryRuleBreak();
    for (const text of [rule, protects])
      for (const line of [text.en, text.ja]) {
        expect(line).toContain('20 Mbit/s');
        expect(line).not.toContain('650');
      }
  });
});
