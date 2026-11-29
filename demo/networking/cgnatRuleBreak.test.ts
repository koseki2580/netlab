/** REQ-451 — the CGN lesson's breakable rule, the per-subscriber port limit (TC-2774). */
import { describe, expect, it } from 'vitest';
import { heavySubscriber } from './cgnat';
import { FLOOD_FLOWS, NO_LIMIT, cgnatRuleBreak } from './cgnatRuleBreak';

describe('TC-2774: without a per-subscriber port limit, one household pushes its neighbours off the address', () => {
  const spec = cgnatRuleBreak();

  it('with no limit, 50,000 flows take 49 of 63 blocks and the address serves 15 subscribers', () => {
    const broken = heavySubscriber(1024, NO_LIMIT, FLOOD_FLOWS);
    expect(broken.blocks).toBe(49);
    expect(broken.refusedFlows).toBe(0);
    expect(broken.subscribersServed).toBe(15);
    expect(spec.answer).toBe('others-lose');
  });

  it('with the one-block limit, the household’s flows past 1,024 are refused and 63 are served', () => {
    const kept = heavySubscriber(1024, 1, FLOOD_FLOWS);
    expect(kept.blocks).toBe(1);
    expect(kept.refusedFlows).toBe(48_976);
    expect(kept.firstRefusedFlow).toBe(1025);
    expect(kept.subscribersServed).toBe(63);
  });

  it('the texts carry the model’s numbers', () => {
    expect(spec.withRule.en).toContain('48,976');
    expect(spec.withRule.ja).toContain('63 人');
    expect(spec.withoutRule.en).toContain('49 of the 63 blocks');
    expect(spec.withoutRule.ja).toContain('15 人');
    expect(spec.withoutRule.en).toContain('48 others');
    expect(spec.protects.en).toContain('48 neighbours');
    expect(spec.protects.ja).toContain('48,976');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options).toHaveLength(4);
  });
});
