import { describe, expect, it } from 'vitest';
import { bgpGracefulRestartRuleBreak, deadRouter } from './bgpGracefulRestartRuleBreak';

describe('TC-2769: a GR helper that ignores the Restart Time black-holes a dead neighbour forever', () => {
  const spec = bgpGracefulRestartRuleBreak();

  it('with the rule off, the stale routes are never deleted and the loss never ends', () => {
    const off = deadRouter(true);
    expect(off.deletedMs).toBeNull();
    expect(off.lossMs).toBe(Infinity);
    expect(off.segments[off.segments.length - 1]).toMatchObject({
      route: 'stale',
      path: 'r1',
      flowing: false,
    });
    expect(spec.answer).toBe('forever');
  });

  it('with the rule on, the routes go at 120.9 s and the backup carries traffic', () => {
    const on = deadRouter(false);
    expect(on.deletedMs).toBe(120_900);
    expect(on.lossMs).toBe(120_900);
    expect(on.segments[on.segments.length - 1]).toMatchObject({ path: 'backup', flowing: true });
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('120.9 s');
    expect(spec.withRule.ja).toContain('120.9 秒');
    expect(spec.withoutRule.en).toContain('never deleted');
    expect(spec.protects.en).toContain('120.9 s');
    expect(spec.protects.ja).toContain('120.9 秒');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
  });

  it('follows the learner’s Restart Time: at 60 s the routes go at 60.9 s, and the answer still comes from the model', () => {
    const at60 = bgpGracefulRestartRuleBreak(60_000);
    expect(deadRouter(false, 60_000).lossMs).toBe(60_900);
    expect(deadRouter(true, 60_000).lossMs).toBe(Infinity);
    expect(at60.withRule.en).toContain('60.9 s');
    expect(at60.withRule.ja).toContain('60.9 秒');
    expect(at60.protects.en).toContain('60.9 s');
    expect(at60.question.en).toContain('Restart Time of 60 s');
    expect(at60.answer).toBe('forever');
    expect(at60.options.filter((option) => option.id === at60.answer)).toHaveLength(1);
  });
});
