/** REQ-451 — "what if a rule broke?" for the L4S lesson (TC-2765). */
import { describe, expect, it } from 'vitest';
import { l4sRuleBreak, smallBuffer } from './l4sRuleBreak';

describe('TC-2765: an L4S sender that ignores loss piles up drops behind a small buffer', () => {
  const spec = l4sRuleBreak();
  it('10-packet buffer: 13,500 drops and a 344-packet window when loss is ignored, 14 drops when it halves', () => {
    const off = smallBuffer(false);
    const on = smallBuffer(true);
    expect(off.drops).toBe(13_500);
    expect(off.rounds[off.rounds.length - 1]!.window).toBe(344);
    expect(on.drops).toBe(14);
    expect(off.marks).toBe(500); // 5 a round: the 10-packet queue less the threshold of 5
    expect(on.drops).toBeLessThan(off.drops / 10);
    expect(spec.answer).toBe('drops-pile-up');
  });
  it('the panel’s texts carry the model’s numbers', () => {
    for (const text of [spec.withoutRule.en, spec.withoutRule.ja]) {
      expect(text).toContain('13,500');
      expect(text).toContain('344');
    }
    for (const text of [spec.withRule.en, spec.withRule.ja]) {
      expect(text).toContain('14');
      expect(text).toContain('83.9');
    }
    for (const text of [spec.protects.en, spec.protects.ja]) {
      expect(text).toContain('14');
      expect(text).toContain('13,500');
    }
  });
  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
  });
});
