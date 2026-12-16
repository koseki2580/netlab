/** REQ-630..634 — the Dynamic Routing questions, answered by the simulator's routing code. */
import { describe, expect, it } from 'vitest';
import '../../src/layers/l3-network/index';
import { bgpProtocol } from '../../src/routing/bgp/BgpProtocol';
import {
  R1_COSTS_TOWARD_R2,
  answerTo,
  lessonQuestion,
  questionsOf,
  r1HandsTo,
} from './dynamicRoutingLesson';
import { C2_NETWORK, buildDynamicRoutingTopology } from './dynamicRoutingNetwork';

const why = (id: Parameters<typeof lessonQuestion>[0], cost?: number) =>
  lessonQuestion(id).why(cost ?? lessonQuestion(id).startCost);

describe('TC-3513: RIP takes the fewest hops, over however slow a link', () => {
  it('R1 hands the packet straight to R4, and the verdict has hops and times', () => {
    expect(answerTo('rip-speed')).toBe('r4');
    for (const text of [why('rip-speed').en, why('rip-speed').ja]) {
      expect(text).toContain('12 ms');
      expect(text).toContain('0.024 ms');
      expect(text).toContain('1 Mbit/s');
    }
    expect(why('rip-speed').en).toContain('1 hop');
    expect(why('rip-speed').en).toContain('2 hops');
    expect(why('rip-speed').ja).toContain('1 ホップ');
  });
});

describe('TC-3514: OSPF takes the lowest total cost', () => {
  it.each(R1_COSTS_TOWARD_R2.map((cost) => [cost] as const))('at cost %d toward R2', (cost) => {
    expect(answerTo('ospf-cost', cost)).toBe(cost < 3 ? 'r2' : cost === 3 ? 'r2+r3' : 'r3');
    expect(why('ospf-cost', cost).en).toContain(`${cost} + 1 + 1 = ${cost + 2}`);
    expect(why('ospf-cost', cost).en).toContain('3 + 1 + 1 = 5');
    expect(why('ospf-cost', cost).ja).toContain(`${cost} + 1 + 1 = ${cost + 2}`);
  });
});

describe('TC-3515: what each protocol does when the link in use fails', () => {
  it.each([
    ['rip-failure', 'r4', 'r2+r3', '180'],
    ['ospf-failure', 'r2', 'r3', 'SPF'],
    ['bgp-failure', 'r2', 'r3', 'UPDATE'],
  ] as const)('%s: from %s to %s', (id, before, after, how) => {
    const question = lessonQuestion(id);
    expect(r1HandsTo(buildDynamicRoutingTopology(question.before(1))).join('+')).toBe(before);
    expect(answerTo(id, 1)).toBe(after);
    expect(question.how?.en).toContain(how);
    expect(question.how?.ja).toContain(how);
  });
});

describe('TC-3512: the BGP decision is explained in the order of RFC 4271', () => {
  const explain = (id: 'bgp-policy' | 'bgp-igp', cost = 1) =>
    bgpProtocol.explainDecision(
      buildDynamicRoutingTopology(lessonQuestion(id).after(cost)),
      'r1',
      C2_NETWORK,
    );

  it('LOCAL_PREF settles it at once', () => {
    const { steps } = explain('bgp-policy');
    expect(steps.map((step) => step.id)).toEqual(['local-pref']);
    expect(steps[0]?.values.map((entry) => entry.value)).toEqual([200, 100]);
    expect(answerTo('bgp-policy')).toBe('r2');
  });

  it('inside one AS the IGP cost settles it, and the BGP Identifier is not reached', () => {
    const { steps } = explain('bgp-igp', 5);
    expect(steps.map((step) => step.id)).toEqual([
      'local-pref',
      'as-path',
      'origin',
      'med',
      'ebgp',
      'igp-cost',
    ]);
    expect(steps[steps.length - 1]?.values.map((entry) => entry.value)).toEqual([6, 4]);
    expect(answerTo('bgp-igp', 5)).toBe('r3');
    expect(why('bgp-igp', 5).en).toContain('2.2.2.2');
  });

  it('at the same IGP cost the BGP Identifier settles it', () => {
    const { steps } = explain('bgp-igp', 3);
    expect(steps[steps.length - 1]?.id).toBe('identifier');
    expect(steps[steps.length - 1]?.remaining).toEqual(['10.0.12.2']);
    expect(answerTo('bgp-igp', 3)).toBe('r2');
  });
});

describe('REQ-630: every question can be answered', () => {
  it.each(['rip', 'ospf', 'bgp'] as const)('%s offers its right answer at every setting', (p) => {
    for (const question of questionsOf(p)) {
      for (const cost of question.setsCost ? R1_COSTS_TOWARD_R2 : [1]) {
        expect(question.options.map((option) => option.id)).toContain(answerTo(question.id, cost));
      }
    }
  });
});
