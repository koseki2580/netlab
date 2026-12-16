import { describe, expect, it } from 'vitest';
import { OFFERED } from './voip';
import { answerRuleResult, voipRuleBreak } from './voipRuleBreak';

describe('TC-3016: answering outside the offer connects a call with no voice', () => {
  const spec = voipRuleBreak();

  it('with the rule off, the G.722-only callee answers 200 with G.722, which the caller cannot use', () => {
    const off = answerRuleResult(false);
    expect(off.setup.status).toBe(200);
    expect(off.setup.chosen).toBe('g722');
    expect(off.setup.rtp).not.toBeNull();
    expect(off.callerCanUse).toBe(false);
    expect(spec.answer).toBe('silent');
  });

  it('with the rule on, the call is refused with 488 and no RTP', () => {
    const on = answerRuleResult(true);
    expect(on.setup.status).toBe(488);
    expect(on.setup.chosen).toBeNull();
    expect(on.setup.rtp).toBeNull();
  });

  it('the texts carry the model outcomes', () => {
    expect(spec.withRule.en).toContain('The status is 488');
    expect(spec.withRule.en).toContain('488 Not Acceptable Here');
    expect(spec.withRule.ja).toContain('488');
    expect(spec.withoutRule.en).toContain('answers 200 OK with G.722 (payload type 9)');
    expect(spec.withoutRule.ja).toContain('G.722（ペイロードタイプ 9）で 200 OK');
    expect(spec.protects.en).toContain('a clear 488');
    expect(spec.protects.ja).toContain('はっきりした 488');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});

describe('TC-3626: the rule is the one RFC 3264 §6.1 has', () => {
  const { rule, withoutRule } = voipRuleBreak();
  it('asks for at least one offered codec and does not forbid naming others', () => {
    expect(rule.en).toContain('at least one codec');
    expect(rule.en).not.toMatch(/only codecs/);
    expect(rule.ja).toContain('少なくとも 1 つ');
    expect(rule.ja).not.toContain('だけです');
  });
  it('without it the answer names no offered codec at all', () => {
    const { setup } = answerRuleResult(false);
    expect(setup.answered.some((codec) => OFFERED.includes(codec))).toBe(false);
    expect(withoutRule.en).toContain('G.722');
  });
});
