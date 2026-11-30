import { describe, expect, it } from 'vitest';
import { macLearningRuleBreak, movedLab, silentMove } from './macLearningRuleBreak';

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

describe('TC-2812: with ageing off the lab shows the moved A, so the broken rule loses a frame instead of looking like an improvement', () => {
  it('after any silence on the slider, B → A leaves by port 1 only and does not reach A on port 3', () => {
    for (const idleS of [10, 290, 400, 600]) {
      const lab = movedLab(idleS);
      expect(lab.step.egress).toEqual([1]);
      expect(lab.step.delivered).toBe(false);
      expect(lab.step.atS).toBe(3 + idleS);
      expect(lab.where.A).toBe(3);
    }
    expect(movedLab(400).text.ja).toBe(
      'A は今ポート 3。B → A はポート 1 からだけ出て、A には届きません。',
    );
    expect(movedLab(400).text.en).toBe(
      'A is on port 3 now. B → A leaves by port 1 only and does not reach A.',
    );
  });

  it('the question names the lesson scene and says the link stays up while A moves silently', () => {
    const { question } = macLearningRuleBreak();
    expect(question.ja).toContain('「ホストが移動する」の場面のあと');
    expect(question.ja).toContain('ポート 1 のリンクは上がったまま、黙ってポート 3 へ移り');
    expect(question.ja).not.toContain('シーン 1');
    expect(question.en).toContain('“A host moves”');
    expect(question.en).not.toContain('scene 1');
  });
});
