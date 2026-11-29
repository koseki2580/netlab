/** REQ-451 — the HTTP caching lesson's breakable rule, revalidation with validators (TC-2775). */
import { describe, expect, it } from 'vitest';
import { DEPLOY_TIME, TIMELINE, simulate } from './httpCache';
import { httpCacheRuleBreak } from './httpCacheRuleBreak';

const laterBytes = (useValidators: boolean) =>
  simulate(TIMELINE, null, useValidators)
    .slice(1)
    .reduce((sum, step) => sum + step.browserBytes, 0);

describe('TC-2775: without validators, every check of an unchanged copy downloads it whole', () => {
  const spec = httpCacheRuleBreak();

  it('without validators there is no 304, and the visits after the first cost 680 kB more', () => {
    const steps = simulate(TIMELINE, null, false);
    expect(steps.flatMap((s) => s.rows).filter((r) => r.status === 304)).toHaveLength(0);
    const index = steps[1]!.rows.find((r) => r.resource.id === 'index')!;
    expect(index.browser).toBe('fetched');
    expect(index.browserBytes).toBe(12_000);
    expect(laterBytes(false) - laterBytes(true)).toBe(680_000);
    expect(spec.answer).toBe('full-downloads');
  });

  it('with validators the same checks are 304s with no body', () => {
    const steps = simulate(TIMELINE);
    expect(steps.flatMap((s) => s.rows).filter((r) => r.status === 304)).toHaveLength(8);
    expect(steps[1]!.rows.find((r) => r.resource.id === 'index')!.browserBytes).toBe(0);
  });

  it('after a deploy the page uses the same versions either way', () => {
    const shown = (useValidators: boolean) =>
      simulate(TIMELINE, DEPLOY_TIME, useValidators).map((s) => s.rows.map((r) => r.version));
    expect(shown(false)).toEqual(shown(true));
  });

  it('the texts carry the model’s numbers', () => {
    expect(spec.withRule.en).toContain('8 answers of 304');
    expect(spec.withRule.ja).toContain('15.00 MB');
    expect(spec.withoutRule.en).toContain('15.68 MB');
    expect(spec.withoutRule.ja).toContain('680 kB');
    expect(spec.withoutRule.en).toContain('80 kB more');
    expect(spec.protects.en).toContain('680 kB');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options).toHaveLength(4);
  });
});
