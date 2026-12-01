import { describe, expect, it } from 'vitest';
import { strippedDownload, tcpOptionsRuleBreak } from './tcpOptionsRuleBreak';

describe('TC-2861: a client that scales its window although the SYN-ACK never agreed slows the download below no scaling', () => {
  const spec = tcpOptionsRuleBreak();

  it('with the rule, the stripped option leaves both shifts at 0: 65,535 bytes, 3,495,200 bit/s at 150 ms', () => {
    expect(strippedDownload(150, true)).toEqual({
      shift: 0,
      fieldValue: 65_535,
      windowServerSees: 65_535,
      throughputBps: 3_495_200,
    });
  });

  it('without it, the client writes 18,750,000 >> 9 = 36,621 and the server reads 36,621 bytes: 1,953,120 bit/s', () => {
    expect(strippedDownload(150, false)).toEqual({
      shift: 9,
      fieldValue: 36_621,
      windowServerSees: 36_621,
      throughputBps: 1_953_120,
    });
    expect(spec.answer).toBe('slower');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('65,535 bytes');
    expect(spec.withRule.en).toContain('3.5 Mbit/s');
    expect(spec.withoutRule.en).toContain('36,621');
    expect(spec.withoutRule.en).toContain('2.0 Mbit/s');
    expect(spec.withoutRule.ja).toContain('36,621 バイト');
    expect(spec.protects.en).toContain('512');
    expect(spec.protects.ja).toContain('512 分の 1');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
