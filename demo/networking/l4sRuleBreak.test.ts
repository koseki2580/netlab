/** REQ-451 — "what if a rule broke?" for the L4S lesson (TC-2765). */
import { describe, expect, it } from 'vitest';
import { RULE_BREAK_BUFFER, l4sRuleBreak, smallBuffer } from './l4sRuleBreak';

describe('TC-2765: an L4S sender that ignores loss behind a bottleneck that does not mark piles up drops', () => {
  const spec = l4sRuleBreak();
  it('10-packet buffer, no ECN marks: 33,750 drops and a 695-packet window when loss is ignored, 22 drops when it halves', () => {
    const off = smallBuffer(false);
    const on = smallBuffer(true);
    expect(RULE_BREAK_BUFFER).toBe(10);
    expect(off.drops).toBe(33_750);
    expect(off.rounds[off.rounds.length - 1]!.window).toBe(695);
    expect(on.drops).toBe(22);
    expect(on.utilisationPct).toBe(82.4);
    // The bottleneck marks nothing, with the rule on or off.
    expect(off.marks).toBe(0);
    expect(on.marks).toBe(0);
    expect(on.drops).toBeLessThan(off.drops / 10);
    expect(spec.answer).toBe('drops-pile-up');
  });
  it('the panel’s texts carry the model’s numbers', () => {
    for (const text of [spec.question.en, spec.question.ja]) {
      expect(text).toContain('10');
    }
    for (const text of [spec.withoutRule.en, spec.withoutRule.ja]) {
      expect(text).toContain('33,750');
      expect(text).toContain('695');
      expect(text).toContain('100');
    }
    for (const text of [spec.withRule.en, spec.withRule.ja]) {
      expect(text).toContain('22');
      expect(text).toContain('82.4');
    }
    for (const text of [spec.protects.en, spec.protects.ja]) {
      expect(text).toContain('22');
      expect(text).toContain('33,750');
    }
  });
  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
    expect(spec.options.length).toBeLessThanOrEqual(4);
  });
});
