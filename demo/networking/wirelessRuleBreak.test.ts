import { describe, expect, it } from 'vitest';
import { collided, wirelessRuleBreak } from './wirelessRuleBreak';

describe('TC-3010: without carrier sense, stations that hear each other collide like hidden ones', () => {
  const spec = wirelessRuleBreak();

  it('with carrier sense off, sta-a and sta-b collide whether or not they hear each other', () => {
    expect(collided('heard', false)).toEqual(['sta-a', 'sta-b']);
    expect(collided('hidden', false)).toEqual(['sta-a', 'sta-b']);
    expect(spec.answer).toBe('heard-collide');
  });

  it('with carrier sense on, only the hidden stations collide', () => {
    expect(collided('heard', true)).toEqual([]);
    expect(collided('hidden', true)).toEqual(['sta-a', 'sta-b']);
  });

  it('the texts carry the model outcomes', () => {
    expect(spec.withRule.en).toContain('(collided: none)');
    expect(spec.withRule.ja).toContain('衝突：なし');
    expect(spec.withoutRule.en).toContain('collide too: Station A, Station B, the same 2 stations');
    expect(spec.withoutRule.ja).toContain('同じ 2 台');
    expect(spec.protects.en).toContain('still collide (Station A, Station B)');
    expect(spec.protects.ja).toContain('（Station A, Station B）');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options.length).toBeGreaterThanOrEqual(3);
  });
});
