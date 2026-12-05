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
import { arpAsks } from './simChallengeKit';

const A: MulticastReceiver = { id: 'receiver-a', portId: 'p2', vlanId: 10 };
const B: MulticastReceiver = { id: 'receiver-b', portId: 'p3', vlanId: 10 };
const C: MulticastReceiver = { id: 'receiver-c', portId: 'p4', vlanId: 20 };

function lesson() {
  const harness = simHarness(MULTICAST_TOPOLOGY);
  const actions = multicastLessonActions(harness.engine, harness.sendPacket);
  const challenges = () =>
    multicastChallenges(multicastObservation(harness.state(), harness.topology));
  return {
    ...actions,
    challenges,
    state: harness.state,
    toggleEdge: harness.toggleEdge,
    byId: (id: string) => challenges().find((c) => c.id === id)!,
  };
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
    expect(reached.why.en).toContain('SW1 never sent it out of fa0/3 to Receiver-B');
    expect(reached.why.en).toContain('(no joined port in its snooping table: no-egress-in-vlan)');
    expect(reached.why.ja).toContain('SW1 は fa0/3（Receiver-B）にはフレームを出しませんでした');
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

describe('TC-3070: a datagram to the group asks nobody by ARP and goes out to the group MAC (RFC 1112 §6.4)', () => {
  it('the Sender sends 224.1.2.3 to 01:00:5e:01:02:03 without asking for any receiver’s address', async () => {
    const scene = lesson();
    scene.setMembership(A, true);
    await scene.send();
    const traces = scene.state().traces;
    expect(traces).toHaveLength(2);
    for (const trace of traces) {
      expect(arpAsks(trace)).toEqual([]);
      const sent = trace.hops.find((hop) => hop.nodeId === 'sender' && hop.event === 'create');
      expect(sent?.dstMac).toBe('01:00:5e:01:02:03');
      expect(trace.hops.find((hop) => hop.nodeId === 'switch-1')?.dstMac).toBe('01:00:5e:01:02:03');
    }
    expect(traces.map((t) => [t.dstNodeId, t.status])).toEqual([
      ['receiver-a', 'delivered'],
      ['receiver-b', 'dropped'],
    ]);
  });
});

describe('TC-3076: a link toggle that re-sends only the last copy does not combine with an older copy for credit (X2)', () => {
  it('A and B joined and sent, then B leaves and a link is toggled: only-member is not reached', async () => {
    const scene = lesson();
    scene.setMembership(A, true);
    scene.setMembership(B, true);
    await scene.send();
    scene.setMembership(B, false);
    // The re-send carries only the last packet (B's copy), under the new state.
    await scene.toggleEdge('e-rc');
    expect(scene.byId('only-member').reached).toBe(false);
    // A real send under the same state does reach it.
    await scene.send();
    expect(scene.byId('only-member').reached).toBe(true);
  });
});
