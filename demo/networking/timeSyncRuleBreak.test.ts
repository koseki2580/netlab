import { describe, expect, it } from 'vitest';
import { PTP_SCENE, ptp } from './timeSync';
import { timeSyncRuleBreak } from './timeSyncRuleBreak';

describe('TC-2863: a PTP slave that ignores the correctionField is as far off as behind an ordinary switch', () => {
  const spec = timeSyncRuleBreak();

  it('with the rule, the transparent clock leaves −50 ns', () => {
    expect(ptp(PTP_SCENE, 'transparent').errorNs).toBe(-50);
  });

  it('without it, the slave is 189,950 ns off although the switch still fills in the field', () => {
    expect(ptp(PTP_SCENE, 'transparent', { useCorrection: false }).errorNs).toBe(189_950);
    expect(spec.answer).toBe('like-ordinary');
  });

  it('the default keeps today’s behaviour for both switches', () => {
    expect(ptp(PTP_SCENE, 'ordinary', { useCorrection: false })).toEqual(
      ptp(PTP_SCENE, 'ordinary'),
    );
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('50 ns');
    expect(spec.withoutRule.en).toContain('189.95 µs');
    expect(spec.withoutRule.ja).toContain('189.95 µs');
    expect(spec.protects.en).toContain('400 µs');
    expect(spec.protects.ja).toContain('20 µs');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
