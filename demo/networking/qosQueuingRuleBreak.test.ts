/** REQ-451 — the QoS queuing lesson's breakable rule, the LLQ priority policer (TC-2773). */
import { describe, expect, it } from 'vitest';
import { runLink } from './qosQueuing';
import { qosQueuingRuleBreak } from './qosQueuingRuleBreak';

describe('TC-2773: without its policer, a priority class marked by mistake starves bulk', () => {
  const spec = qosQueuingRuleBreak();

  it('with the policer off, calls lose nothing but bulk is left about 1 Mbit/s', () => {
    const broken = runLink({ scheduler: 'priority-unpoliced', rogueEf: true });
    expect(broken.voice.lossPct).toBe(0);
    expect(broken.bulk.mbpsDuringTransfer).toBeCloseTo(1.044, 3);
    expect(broken.rogue.mbpsDuringTransfer).toBeCloseTo(7.992, 3);
    expect(broken.bulk.lossPct).toBe(85);
    expect(spec.answer).toBe('bulk-starved');
  });

  it('with the policer on, bulk keeps about 8 Mbit/s and calls lose 2.8 %', () => {
    const kept = runLink({ scheduler: 'llq', rogueEf: true });
    expect(kept.bulk.mbpsDuringTransfer).toBeCloseTo(7.992, 3);
    expect(kept.rogue.mbpsDuringTransfer).toBeCloseTo(1.068, 3);
    expect(kept.voice.lossPct).toBe(2.8);
  });

  it('the texts carry the model’s numbers', () => {
    expect(spec.withRule.en).toContain('7.99 Mbit/s');
    expect(spec.withRule.ja).toContain('2.8 %');
    expect(spec.withoutRule.en).toContain('1.04 Mbit/s');
    expect(spec.withoutRule.ja).toContain('85 %');
    expect(spec.withoutRule.en).toContain('1156 ms');
    expect(spec.protects.en).toContain('7.99 Mbit/s');
    expect(spec.protects.ja).toContain('1.04 Mbit/s');
  });

  it('exactly one option is the answer', () => {
    expect(spec.options.filter((option) => option.id === spec.answer)).toHaveLength(1);
    expect(spec.options).toHaveLength(4);
  });
});
