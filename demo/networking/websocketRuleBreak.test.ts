import { describe, expect, it } from 'vitest';
import { afterDrop, websocketRuleBreak } from './websocketRuleBreak';

describe('TC-2853: a client that resends every request after a dropped connection places the order twice', () => {
  const spec = websocketRuleBreak();

  it('resending only idempotent requests leaves the server as one delivery would: 1 order, 15 points', () => {
    expect(afterDrop(false)).toEqual({
      resent: ['get-feed', 'put-name', 'delete-item'],
      state: { name: 'Aiko', cart: [3], orders: 1, points: 15 },
    });
  });

  it('resending all of them makes 2 orders and 20 points; name and cart are unchanged by the repeat', () => {
    expect(afterDrop(true)).toEqual({
      resent: ['get-feed', 'put-name', 'delete-item', 'post-order', 'patch-points'],
      state: { name: 'Aiko', cart: [3], orders: 2, points: 20 },
    });
    expect(spec.answer).toBe('doubled');
  });

  it('the texts carry the model numbers', () => {
    expect(spec.withRule.en).toContain('1 order and points = 15');
    expect(spec.withRule.ja).toContain('注文 1 件');
    expect(spec.withoutRule.en).toContain('2 orders and points = 20');
    expect(spec.withoutRule.ja).toContain('注文 2 件');
    expect(spec.protects.en).toContain('1 order');
    expect(spec.protects.ja).toContain('5 ポイント');
  });

  it('exactly one option is the answer, and each option names a distinct end state', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(new Set(spec.options.map((option) => option.label.en)).size).toBe(spec.options.length);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
