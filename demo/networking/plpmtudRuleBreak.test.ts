import { describe, expect, it } from 'vitest';
import { search } from './plpmtud';
import { congestedSearch, plpmtudRuleBreak } from './plpmtudRuleBreak';

describe('TC-2771: PLPMTUD that gives up a size after one lost probe settles too small', () => {
  const spec = plpmtudRuleBreak();

  it('with the rule off, the congestion-lost 1326-byte probe rules it out and the search settles at 1318', () => {
    const off = congestedSearch(1);
    expect(off.probes[1]).toMatchObject({ size: 1326, acked: false, sent: 1 });
    expect(off.plpmtu).toBe(1318);
    expect(spec.answer).toBe('smaller');
  });

  it('with the rule on, the probe is retried and the search settles at 1349, as with no loss', () => {
    const on = congestedSearch(3);
    expect(on.probes[1]).toMatchObject({ size: 1326, acked: true, sent: 2 });
    expect(on.plpmtu).toBe(1349);
    expect(on.plpmtu).toBe(search(1400).plpmtu);
    expect(on.datagrams).toBe(search(1400).datagrams + 1);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('1349 bytes');
    expect(spec.withoutRule.en).toContain('1318 bytes: 31 bytes smaller');
    expect(spec.withoutRule.ja).toContain('31 バイト');
    expect(spec.protects.en).toContain('1318 bytes');
    expect(spec.protects.ja).toContain('1318 バイト');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
  });
});
