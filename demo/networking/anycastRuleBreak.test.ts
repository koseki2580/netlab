import { describe, expect, it } from 'vitest';
import { FAILED_SITE, anycastRuleBreak, siteFails } from './anycastRuleBreak';

describe('TC-2932: a site whose servers fail but which keeps announcing the prefix black-holes the users routed to it', () => {
  const spec = anycastRuleBreak();
  const view = (withdraws: boolean) =>
    siteFails(withdraws).map(
      (row) => `${row.user} ${row.route.site} ${row.route.rttMs} ${row.answered}`,
    );

  it('the question fails Frankfurt', () => {
    expect(FAILED_SITE).toBe('site-fra');
  });

  it('with the withdrawal, Singapore moves to Tokyo (74 ms) and London to New York (102 ms); everyone is answered', () => {
    expect(view(true)).toEqual([
      'isp-osaka site-tyo 12 true',
      'isp-sg site-tyo 74 true',
      'isp-london site-nyc 102 true',
      'isp-chicago site-nyc 22 true',
    ]);
  });

  it('without it, Singapore and London still go to Frankfurt and get no answer', () => {
    expect(view(false)).toEqual([
      'isp-osaka site-tyo 12 true',
      'isp-sg site-fra 162 false',
      'isp-london site-fra 18 false',
      'isp-chicago site-nyc 22 true',
    ]);
    expect(spec.answer).toBe('some-lost');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('162 → 74 ms');
    expect(spec.withRule.ja).toContain('18 → 102 ms');
    expect(spec.withoutRule.en).toContain('2 of the 4 users');
    expect(spec.withoutRule.ja).toContain('4 人のうち 2 人');
    expect(spec.protects.en).toContain('RFC 4786');
    expect(spec.protects.ja).toContain('2 人');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
