/** REQ-451 — "what if a rule broke?" for the Happy Eyeballs lesson (TC-2767). */
import { describe, expect, it } from 'vitest';
import { happyEyeballsRuleBreak, workingV6 } from './happyEyeballsRuleBreak';

describe('TC-2767: Happy Eyeballs with no Connection Attempt Delay opens two connections where one would do', () => {
  const spec = happyEyeballsRuleBreak();
  it('working IPv6: IPv6 at 20 ms either way, but 2 attempts with no delay against 1 with 250 ms', () => {
    const off = workingV6(false);
    const on = workingV6(true);
    expect(off).toEqual({ outcome: { family: 'IPv6', connectedMs: 20 }, attempts: 2 });
    expect(on).toEqual({ outcome: { family: 'IPv6', connectedMs: 20 }, attempts: 1 });
    expect(spec.answer).toBe('double');
  });
  it('the panel’s texts carry the model’s numbers', () => {
    for (const text of [spec.withoutRule.en, spec.withoutRule.ja]) {
      expect(text).toContain('20 ms');
      expect(text).toContain('2');
      expect(text).toContain('30 ms');
      expect(text).toContain('280 ms');
    }
    for (const text of [spec.withRule.en, spec.withRule.ja]) {
      expect(text).toContain('250 ms');
      expect(text).toContain('20 ms');
      expect(text).toContain('1');
    }
    for (const text of [spec.protects.en, spec.protects.ja]) {
      expect(text).toContain('250 ms');
      expect(text).toContain('2');
    }
  });
  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
  });
});
