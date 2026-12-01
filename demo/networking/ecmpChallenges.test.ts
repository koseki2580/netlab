/**
 * TC-2894: the ECMP lesson's challenge (REQ-449) is reached only by what the
 * simulation engine did with the learner's flows: the hash, bucket and next
 * hop Leaf A recorded for each. The engine runs headless here, driven by the
 * lesson's own send action.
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

describe('TC-2894: the ECMP challenge is reached only by the engine sending a repeated flow the same way', () => {
  it('is not reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([['same-flow-same-path', false]]);
  });

  it('near miss: one press sends eight different flows, none of them twice', async () => {
    const scene = lesson();
    await scene.sendFlows();
    expect(scene.byId('same-flow-same-path').reached).toBe(false);
  });

  it('a second press sends each flow again; the engine hashes it to the same next hop', async () => {
    const scene = lesson();
    await scene.sendFlows();
    await scene.sendFlows();
    const reached = scene.byId('same-flow-same-path');
    expect(reached.reached).toBe(true);
    // The engine's decision for flow 1: its five values, hash and next hop.
    expect(reached.why.en).toContain('10.0.0.10:49152 → 10.0.4.10:443 UDP');
    expect(reached.why.en).toContain('3253836534');
    expect(reached.why.en).toContain('bucket 1 of 2');
    expect(reached.why.en).toContain('10.0.12.2 (Spine 1)');
    expect(reached.why.en).toContain('via Spine 2');
    expect(reached.why.ja).toContain('3253836534');
    expect(reached.why.ja).toContain('10.0.12.2（Spine 1）');
  });
});
