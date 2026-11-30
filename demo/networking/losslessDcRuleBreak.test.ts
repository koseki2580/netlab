/** REQ-451 — "what if a rule broke?" for the lossless data-centre lesson (TC-2766). */
import { describe, expect, it } from 'vitest';
import { simulate } from './losslessDc';
import { incast, losslessDcRuleBreak } from './losslessDcRuleBreak';

describe('TC-2766: PFC with no headroom drops nearly as much as plain Ethernet', () => {
  const spec = losslessDcRuleBreak();
  it('8-to-1 incast, 96 m: no headroom drops 223 of 512 after 5 XOFFs, close to plain’s 257; 10 frames of headroom drop none after 6 XOFFs', () => {
    const off = incast(false);
    const on = incast(true);
    const plain = simulate('plain');
    expect(off).toMatchObject({ drops: 223, pauses: 5, offered: 512 });
    expect(off.drops).toBeLessThan(plain.drops);
    expect(off.drops).toBeGreaterThanOrEqual(0.8 * plain.drops);
    expect(on).toMatchObject({ drops: 0, pauses: 6, delivered: 512 });
    expect(spec.answer).toBe('like-plain');
  });
  it('the panel’s texts carry the model’s numbers', () => {
    for (const text of [spec.withoutRule.en, spec.withoutRule.ja]) {
      expect(text).toContain('223');
      expect(text).toContain('257');
      expect(text).toContain('512');
    }
    for (const text of [spec.withRule.en, spec.withRule.ja]) {
      expect(text).toContain('6');
      expect(text).toContain('512');
    }
    for (const text of [spec.protects.en, spec.protects.ja]) {
      expect(text).toContain('223');
      expect(text).toContain('96 m');
    }
  });
  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
  });
});
