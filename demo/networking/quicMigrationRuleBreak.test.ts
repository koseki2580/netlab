import { describe, expect, it } from 'vitest';
import { cidResult, quicMigrationRuleBreak } from './quicMigrationRuleBreak';

describe('TC-3020: a phone that keeps its connection ID on a new network stays connected but becomes linkable', () => {
  const spec = quicMigrationRuleBreak();

  it('with the rule off, the same ID shows on Wi-Fi and mobile data, and the server still finds the connection in 60 ms', () => {
    const off = cidResult(false);
    expect(off.onWifi).toBe('5f1c9a02d4e7b318');
    expect(off.onMobile.arrivingKey).toBe('5f1c9a02d4e7b318');
    expect(off.onMobile.matched).toBe(true);
    expect(off.linkable).toBe(true);
    expect(off.totalMs).toBe(60);
    expect(spec.answer).toBe('linkable');
  });

  it('with the rule on, the phone switches to a spare ID that cannot be linked', () => {
    const on = cidResult(true);
    expect(on.onMobile.arrivingKey).toBe('b7e04d3c91a2f650');
    expect(on.onMobile.matched).toBe(true);
    expect(on.linkable).toBe(false);
    expect(on.totalMs).toBe(60);
  });

  it('the texts carry the model values', () => {
    expect(spec.withRule.en).toContain('b7e04d3c91a2f650 on mobile data');
    expect(spec.withRule.ja).toContain('60 ms');
    expect(spec.withoutRule.en).toContain('sends 5f1c9a02d4e7b318 on mobile data too');
    expect(spec.withoutRule.en).toContain('after 60 ms');
    expect(spec.withoutRule.ja).toContain('5f1c9a02d4e7b318');
    expect(spec.protects.en).toContain('60 ms and 60 ms');
    expect(spec.protects.ja).toContain('60 ms と 60 ms');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
