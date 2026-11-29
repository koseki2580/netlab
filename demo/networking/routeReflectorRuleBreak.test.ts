import { describe, expect, it } from 'vitest';
import { loopCheckResult, routeReflectorRuleBreak } from './routeReflectorRuleBreak';

describe('TC-2760: without the RFC 4456 loop checks, A is sent its own route back', () => {
  const spec = routeReflectorRuleBreak();

  it('with the checks off, 10 UPDATEs, none dropped, and A accepts 2 copies of its own route', () => {
    expect(loopCheckResult(false)).toEqual({
      updates: 10,
      backAtOrigin: 2,
      dropped: 0,
      reachesC: true,
    });
    expect(spec.answer).toBe('back-to-a');
  });

  it('with the checks on, 6 UPDATEs, 2 dropped, and none comes back to A', () => {
    expect(loopCheckResult(true)).toEqual({
      updates: 6,
      backAtOrigin: 0,
      dropped: 2,
      reachesC: true,
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('6 UPDATEs are sent and 2 are dropped');
    expect(spec.withRule.ja).toContain('6 回');
    expect(spec.withoutRule.en).toContain('10 UPDATEs');
    expect(spec.withoutRule.en).toContain('accepts 2 copies');
    expect(spec.withoutRule.ja).toContain('2 本');
    expect(spec.protects.en).toContain('save 4 UPDATEs');
    expect(spec.protects.ja).toContain('4 回');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
