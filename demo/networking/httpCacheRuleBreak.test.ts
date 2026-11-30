/** REQ-451 — the HTTP caching lesson's breakable rule, revalidation with validators (TC-2775). */
import { describe, expect, it } from 'vitest';
import { DEPLOY_TIME, TIMELINE, simulate } from './httpCache';
import {
  BIGGEST_DIFFERENCE_VISIT,
  extraWithoutValidators,
  httpCacheRuleBreak,
} from './httpCacheRuleBreak';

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

describe('TC-2830: the timeline shows what validators save: breaking jumps to the visit with the biggest difference', () => {
  it('per visit, the browser receives 0, 12, 314 and 354 kB more without validators: 680 kB in all', () => {
    const extra = extraWithoutValidators();
    expect(extra.map((visit) => visit.time)).toEqual([...TIMELINE]);
    expect(extra.map((visit) => visit.extraBytes)).toEqual([0, 12_000, 314_000, 354_000]);
    expect(extra.reduce((sum, visit) => sum + visit.extraBytes, 0)).toBe(680_000);
  });

  it('per file at the last visit: style.css 40 kB, index.html 12 kB, account.json 2 kB, hero.jpg 300 kB, the no-store download 0', () => {
    expect(extraWithoutValidators()[3]!.rows).toEqual({
      style: 40_000,
      index: 12_000,
      account: 2_000,
      download: 0,
      image: 300_000,
    });
  });

  it('the visit shown when the rule is turned off is the one that differs most: the last (t = 2 h)', () => {
    expect(BIGGEST_DIFFERENCE_VISIT).toBe(3);
    expect(TIMELINE[BIGGEST_DIFFERENCE_VISIT]).toBe(7200);
  });
});
