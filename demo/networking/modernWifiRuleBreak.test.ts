import { describe, expect, it } from 'vitest';
import { airtimes, modernWifiRuleBreak } from './modernWifiRuleBreak';

describe('TC-3014: without the per-transmission cost, OFDMA saves nothing and twice the rate wins', () => {
  const spec = modernWifiRuleBreak();

  it('with the cost off, twice the rate takes 240 µs and OFDMA 546 µs, slower than 480 µs one at a time', () => {
    const off = airtimes(false);
    expect(off.single.totalUs).toBe(480);
    expect(off.faster.totalUs).toBe(240);
    expect(off.ofdma.totalUs).toBe(546);
    expect(spec.answer).toBe('faster');
  });

  it('with the cost on, OFDMA is fastest: 1346 µs against 6240 and 6480 µs', () => {
    const on = airtimes(true);
    expect(on.ofdma.totalUs).toBe(1346);
    expect(on.ofdma.transmissions).toBe(4);
    expect(on.faster.totalUs).toBe(6240);
    expect(on.single.totalUs).toBe(6480);
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('6480 µs');
    expect(spec.withRule.en).toContain('OFDMA gives 1346 µs');
    expect(spec.withRule.ja).toContain('1346 µs');
    expect(spec.withoutRule.en).toContain('twice the rate 240 µs, and OFDMA 546 µs');
    expect(spec.withoutRule.ja).toContain('546 µs');
    expect(spec.protects.en).toContain('about 26.7 µs per phone');
    expect(spec.protects.ja).toContain('約 26.7 µs');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
