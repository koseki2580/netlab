/**
 * TC-2894 / TC-3063: the ECMP lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did with the learner's flows: the hash, bucket
 * and next hop Leaf A recorded for each. The engine runs headless here, driven
 * by the lesson's own send actions.
 */
import { describe, expect, it } from 'vitest';
import { ecmpChallenges, ecmpLessonActions, ecmpObservation } from './ecmpChallenges';
import { ecmpTopology } from './EcmpDemo';
import { simHarness } from './simHarness';

function lesson() {
  const harness = simHarness(ecmpTopology());
  const challenges = () => ecmpChallenges(ecmpObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, ...ecmpLessonActions(harness.sendPacket) };
}

// From the engine: 49152 and 49153 hash to Spine 1 (10.0.12.2), 49154 and 49160 to Spine 2.

describe('TC-2894: same-flow-same-path needs a flow from the burst, sent alone, that Leaf A sends via Spine 2', () => {
  it('nothing is reached before anything is sent, nor by pressing the eight-flow send twice', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['split-two-flows', false],
      ['same-flow-same-path', false],
    ]);
    await scene.sendFlows();
    await scene.sendFlows();
    expect(scene.challenges().some((c) => c.reached)).toBe(false);
  });

  it('near misses: a burst flow that went via Spine 1; a Spine 2 port the burst never sent', async () => {
    const scene = lesson();
    await scene.sendFlows();
    await scene.sendFlow(49152);
    expect(scene.byId('same-flow-same-path').reached).toBe(false);
    await scene.sendFlow(49160);
    expect(scene.byId('same-flow-same-path').reached).toBe(false);
  });

  it('port 49154 alone, after the burst: the same hash and next hop as in the burst', async () => {
    const scene = lesson();
    await scene.sendFlows();
    await scene.sendFlow(49154);
    const reached = scene.byId('same-flow-same-path');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('10.0.0.10:49154 → 10.0.4.10:443 UDP had been sent 1 time');
    expect(reached.why.en).toContain('858377161');
    expect(reached.why.en).toContain('bucket 2 of 2');
    expect(reached.why.en).toContain('10.0.13.2 (Spine 2)');
    expect(reached.why.ja).toContain('10.0.13.2（Spine 2）');
  });

  it('is not credited once the burst is what is on screen again (the last action)', async () => {
    const scene = lesson();
    await scene.sendFlows();
    await scene.sendFlow(49154);
    await scene.sendFlows();
    expect(scene.byId('same-flow-same-path').reached).toBe(false);
  });
});

describe('TC-3063: split-two-flows needs two single flows, differing only in port, on different spines', () => {
  it('near miss: two flows whose ports both hash to Spine 1', async () => {
    const scene = lesson();
    await scene.sendFlow(49152);
    await scene.sendFlow(49153);
    expect(scene.byId('split-two-flows').reached).toBe(false);
  });

  it('near miss: the same port twice', async () => {
    const scene = lesson();
    await scene.sendFlow(49154);
    await scene.sendFlow(49154);
    expect(scene.byId('split-two-flows').reached).toBe(false);
  });

  it('49152 then 49154: two hashes, two buckets, two spines', async () => {
    const scene = lesson();
    await scene.sendFlow(49152);
    await scene.sendFlow(49154);
    const reached = scene.byId('split-two-flows');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'hashed to 3253836534, bucket 1 of 2, via 10.0.12.2 (Spine 1)',
    );
    expect(reached.why.en).toContain('hashed to 858377161, bucket 2, via 10.0.13.2 (Spine 2)');
    expect(reached.why.en).toContain('source port differed, 49152 and 49154');
    expect(reached.why.ja).toContain('送信元ポート 49152 と 49154');
  });
});
