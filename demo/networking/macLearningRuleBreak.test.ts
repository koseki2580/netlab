import { describe, expect, it } from 'vitest';
import { macLearningRuleBreak, silentMove } from './macLearningRuleBreak';

describe('TC-2761: a switch that never ages entries cannot reach a host that moved silently', () => {
  const spec = macLearningRuleBreak();

  it('with ageing off, none of the frames at 10, 303 and 3600 s reaches A; all leave by port 1', () => {
    expect(silentMove(false)).toEqual({
      delivered: [false, false, false],
      egress: [[1], [1], [1]],
    });
    expect(spec.answer).toBe('never');
  });

  it('with ageing on, the frames from 303 s on are flooded and reach A on port 3', () => {
    expect(silentMove(true)).toEqual({
      delivered: [false, true, true],
      egress: [[1], [1, 3, 4], [1, 3, 4]],
    });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('2 of 3 frames');
    expect(spec.withRule.en).toContain('from 303 s on');
    expect(spec.withRule.ja).toContain('303 秒');
    expect(spec.withoutRule.en).toContain('0 of 3 frames');
    expect(spec.withoutRule.ja).toContain('3 個のうち届くのは 0 個');
    expect(spec.protects.en).toContain('at most 300 s');
    expect(spec.protects.ja).toContain('最大 300 秒');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
