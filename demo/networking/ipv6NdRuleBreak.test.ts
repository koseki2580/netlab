import { describe, expect, it } from 'vitest';
import { ipv6NdRuleBreak, nudOutcome } from './ipv6NdRuleBreak';

describe('TC-3001: without NUD, A keeps sending to vanished B with its entry still STALE', () => {
  const spec = ipv6NdRuleBreak();

  it('with NUD off, no probe is sent and the entry is still STALE at 80 s', () => {
    expect(nudOutcome(false)).toEqual({
      probes: 0,
      deletedAtS: null,
      finalState: 'STALE',
      untilS: 80,
    });
    expect(spec.answer).toBe('keeps-sending');
  });

  it('with NUD on, 3 unicast probes go unanswered and the entry is deleted at 48 s', () => {
    expect(nudOutcome(true)).toEqual({ probes: 3, deletedAtS: 48, finalState: 'NONE', untilS: 80 });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('3 unicast probes');
    expect(spec.withRule.en).toContain('deleted at 48 s');
    expect(spec.withRule.ja).toContain('48 秒');
    expect(spec.withoutRule.en).toContain('sends 0 probes and the entry is still STALE at 80 s');
    expect(spec.withoutRule.ja).toContain('80 秒');
    expect(spec.protects.en).toContain('3 small solicitations');
    expect(spec.protects.ja).toContain('48 秒');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
