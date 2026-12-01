/**
 * TC-2892: the multicast lesson's challenges (REQ-449) are reached only by what
 * the simulation engine did with the learner's last send: where each copy of
 * the group datagram went and where it stopped. Joins and leaves go through
 * the lesson's own actions, as the page's buttons do.
 */
import { describe, expect, it } from 'vitest';
import { MULTICAST_TOPOLOGY } from './MulticastDemo';
import {
  multicastChallenges,
  multicastLessonActions,
  multicastObservation,
  type MulticastReceiver,
} from './multicastChallenges';
import { simHarness } from './simHarness';

const A: MulticastReceiver = { id: 'receiver-a', portId: 'p2', vlanId: 10 };
const B: MulticastReceiver = { id: 'receiver-b', portId: 'p3', vlanId: 10 };
const C: MulticastReceiver = { id: 'receiver-c', portId: 'p4', vlanId: 20 };

function lesson() {
  const harness = simHarness(MULTICAST_TOPOLOGY);
  const actions = multicastLessonActions(harness.engine, harness.sendPacket);
  const challenges = () =>
    multicastChallenges(multicastObservation(harness.state(), harness.topology));
  return { ...actions, challenges, byId: (id: string) => challenges().find((c) => c.id === id)! };
}

describe('TC-2892: the multicast challenges are reached only by where the engine sent the group copies', () => {
  it('none is reached before a send, nor by the page’s first send with nobody joined (flooded, dropped by the hosts)', async () => {
    const scene = lesson();
    const state = () => scene.challenges().map((c) => [c.id, c.reached]);
    expect(state()).toEqual([
      ['only-member', false],
      ['all-members', false],
    ]);
    await scene.send();
    expect(state()).toEqual([
      ['only-member', false],
      ['all-members', false],
    ]);
  });

  it('only-member: with A joined, the copy for B stops at SW1; the why names the port and the drop reason', async () => {
    const scene = lesson();
    await scene.send();
    scene.setMembership(A, true);
    // Joining sends nothing by itself.
    expect(scene.byId('only-member').reached).toBe(false);
    await scene.send();
    const reached = scene.byId('only-member');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Only Receiver-A had joined 224.1.2.3');
    expect(reached.why.en).toContain('out of fa0/2 alone');
    expect(reached.why.en).toContain('no-egress-in-vlan');
    expect(reached.why.en).toContain('never went out of fa0/3');
    expect(reached.why.ja).toContain('fa0/3');
    expect(scene.byId('all-members').reached).toBe(false);
  });

  it('all-members: A and B joined deliver both copies; near miss: A and C joined (C is in VLAN 20)', async () => {
    const near = lesson();
    near.setMembership(A, true);
    near.setMembership(C, true);
    await near.send();
    expect(near.byId('all-members').reached).toBe(false);

    const scene = lesson();
    scene.setMembership(A, true);
    scene.setMembership(B, true);
    await scene.send();
    const reached = scene.byId('all-members');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('fa0/2 (Receiver-A), fa0/3 (Receiver-B)');
    expect(reached.why.en).toContain('fa0/4 (Receiver-C, VLAN 20)');
    expect(reached.why.ja).toContain('VLAN 10');
    expect(scene.byId('only-member').reached).toBe(false);
  });
});
