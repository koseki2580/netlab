/**
 * TC-2892: the multicast lesson's challenges (REQ-449) are reached only by what
 * the simulation engine did with the learner's last send: where each copy of
 * the group datagram went and where it stopped. Joins and leaves go through
 * the lesson's own actions, as the page's buttons do.
 */
import { describe, expect, it } from 'vitest';
import { MULTICAST_TOPOLOGY } from './MulticastDemo';
import {
  MULTICAST_SWITCH,
  isIgmpTrace,
  lastSendOutcomes,
  multicastChallenges,
  multicastDiagramNotes,
  multicastLessonActions,
  multicastObservation,
  multicastOutcomeLine,
  multicastResult,
  traceToShow,
  type MulticastHost,
} from './multicastChallenges';
import type { PacketHop } from '../../src/types/simulation';
import { simHarness } from './simHarness';
import { arpAsks } from './simChallengeKit';

const A: MulticastHost = {
  id: 'receiver-a',
  portId: 'p2',
  vlanId: 10,
  ip: '10.0.10.11',
  mac: '02:00:00:00:10:11',
};
const B: MulticastHost = {
  id: 'receiver-b',
  portId: 'p3',
  vlanId: 10,
  ip: '10.0.10.12',
  mac: '02:00:00:00:10:12',
};
const C: MulticastHost = {
  id: 'receiver-c',
  portId: 'p4',
  vlanId: 20,
  ip: '10.0.20.21',
  mac: '02:00:00:00:20:21',
};

function lesson() {
  const harness = simHarness(MULTICAST_TOPOLOGY);
  const actions = multicastLessonActions(harness.engine, harness.sendPacket);
  const challenges = () =>
    multicastChallenges(multicastObservation(harness.state(), harness.topology));
  return {
    ...actions,
    challenges,
    /** A press of Join or Leave: the host's own side, and the IGMP message SW1 reads. */
    toggle: async (host: MulticastHost, join: boolean) => {
      actions.setMembership(host, join);
      await actions.announce(host, join);
    },
    snooping: () => harness.engine.getMulticastTableSnapshot(MULTICAST_SWITCH),
    state: harness.state,
    toggleEdge: harness.toggleEdge,
    observation: () => multicastObservation(harness.state(), harness.topology),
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
    await scene.toggle(A, true);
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
    await near.toggle(A, true);
    await near.toggle(C, true);
    await near.send();
    expect(near.byId('all-members').reached).toBe(false);

    const scene = lesson();
    await scene.toggle(A, true);
    await scene.toggle(B, true);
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
    await scene.toggle(A, true);
    await scene.send();
    const traces = scene.state().traces.filter((trace) => !isIgmpTrace(trace));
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
    await scene.toggle(A, true);
    await scene.toggle(B, true);
    await scene.send();
    await scene.toggle(B, false);
    // The re-send carries only the last packet (B's copy), under the new state.
    await scene.toggleEdge('e-rc');
    expect(scene.byId('only-member').reached).toBe(false);
    // A real send under the same state does reach it.
    await scene.send();
    expect(scene.byId('only-member').reached).toBe(true);
  });
});

const outcomeOf = (scene: ReturnType<typeof lesson>) => {
  const outcomes = lastSendOutcomes(scene.observation());
  return outcomes?.map((o) => [o.receiver, o.kind, o.port, o.reason ?? null]) ?? null;
};

describe('TC-3260: each VLAN 10 receiver’s outcome of the last send, read from its trace', () => {
  it('none before a send; nobody joined: both reached and thrown away as not members', async () => {
    const scene = lesson();
    expect(outcomeOf(scene)).toBeNull();
    expect(multicastResult(null)).toEqual({ en: 'not sent', ja: '未送信' });
    await scene.send();
    expect(outcomeOf(scene)).toEqual([
      ['receiver-a', 'discarded', 'fa0/2', 'not-group-member'],
      ['receiver-b', 'discarded', 'fa0/3', 'not-group-member'],
    ]);
    const outcomes = lastSendOutcomes(scene.observation());
    expect(multicastResult(outcomes)).toEqual({ en: 'none received', ja: '受信なし' });
    expect(traceToShow(outcomes)).toBeNull();
  });

  it('A only: A received via fa0/2, SW1 kept B’s copy off fa0/3, and the trace to show is A’s', async () => {
    const scene = lesson();
    await scene.toggle(A, true);
    await scene.send();
    expect(outcomeOf(scene)).toEqual([
      ['receiver-a', 'received', 'fa0/2', null],
      ['receiver-b', 'kept-off', 'fa0/3', 'no-egress-in-vlan'],
    ]);
    const outcomes = lastSendOutcomes(scene.observation())!;
    expect(multicastResult(outcomes)).toEqual({ en: 'A received', ja: 'A が受信' });
    const toA = scene.state().traces.find((t) => t.dstNodeId === 'receiver-a')!;
    expect(traceToShow(outcomes)).toBe(toA.packetId);
    const lines = outcomes.map(multicastOutcomeLine);
    expect(lines[0]!.en).toBe('Receiver-A: received (SW1 sent it out of fa0/2)');
    expect(lines[1]!.en).toBe(
      'Receiver-B: not sent: SW1 kept it off fa0/3 (IGMP snooping: no member on that port, no-egress-in-vlan)',
    );
    expect(lines[1]!.ja).toContain('fa0/3 に出さなかった');
  });

  it('A and B: both received', async () => {
    const scene = lesson();
    await scene.toggle(A, true);
    await scene.toggle(B, true);
    await scene.send();
    expect(outcomeOf(scene)?.map(([, kind]) => kind)).toEqual(['received', 'received']);
    expect(multicastResult(lastSendOutcomes(scene.observation()))?.en).toBe('A, B received');
  });
});

describe('TC-3261: the diagram notes give each host its SW1 port and VLAN, and each receiver its outcome', () => {
  const textOf = (notes: ReturnType<typeof multicastDiagramNotes>) =>
    Object.fromEntries(notes.map((note) => [note.nodeId, note.text]));

  it('before a send: the ports only', () => {
    expect(textOf(multicastDiagramNotes(MULTICAST_TOPOLOGY, null, 'en'))).toEqual({
      sender: 'SW1 fa0/1 · VLAN 10',
      'receiver-a': 'SW1 fa0/2 · VLAN 10',
      'receiver-b': 'SW1 fa0/3 · VLAN 10',
      'receiver-c': 'SW1 fa0/4 · VLAN 20',
    });
  });

  it('after a send with A joined: A received, B kept off by snooping, in each language', async () => {
    const scene = lesson();
    await scene.toggle(A, true);
    await scene.send();
    const outcomes = lastSendOutcomes(scene.observation());
    const en = textOf(multicastDiagramNotes(MULTICAST_TOPOLOGY, outcomes, 'en'));
    expect(en['receiver-a']).toBe('SW1 fa0/2 · VLAN 10\n✓ received');
    expect(en['receiver-b']).toBe('SW1 fa0/3 · VLAN 10\nkept off by snooping');
    expect(en['receiver-c']).toBe('SW1 fa0/4 · VLAN 20');
    const ja = textOf(multicastDiagramNotes(MULTICAST_TOPOLOGY, outcomes, 'ja'));
    expect(ja['receiver-a']).toBe('SW1 fa0/2 · VLAN 10\n✓ 受信');
    expect(ja['receiver-b']).toBe('SW1 fa0/3 · VLAN 10\nスヌーピングで出さず');
  });
});

describe('TC-3462: joining and leaving send IGMP messages through SW1', () => {
  it('a join sends a Membership Report to the group, a leave a Leave Group to 224.0.0.2', async () => {
    const scene = lesson();
    scene.setMembership(A, true);
    await scene.announce(A, true);
    expect(scene.state().traces).toHaveLength(1);
    const report = scene.state().traces[scene.state().traces.length - 1]!;
    expect(report.srcNodeId).toBe('receiver-a');
    const first = report.hops[0]!;
    expect([first.dstIp, first.dstMac, first.protocol]).toEqual([
      '224.1.2.3',
      '01:00:5e:01:02:03',
      'IGMP',
    ]);
    expect(
      report.hops.some((hop: PacketHop) => hop.nodeId === 'switch-1' && hop.event === 'forward'),
    ).toBe(true);

    scene.setMembership(A, false);
    await scene.announce(A, false);
    const leave = scene.state().traces[scene.state().traces.length - 1]!.hops[0]!;
    expect([leave.dstIp, leave.dstMac]).toEqual(['224.0.0.2', '01:00:5e:00:00:02']);
  });

  it('the report does not stand in for the group send the challenges read', async () => {
    const scene = lesson();
    scene.setMembership(A, true);
    await scene.announce(A, true);
    expect(lastSendOutcomes(scene.observation())).toBeNull();
    await scene.send();
    scene.setMembership(B, true);
    await scene.announce(B, true);
    // The last group send is still the one read, with B's report after it.
    expect(scene.byId('only-member').reached).toBe(true);
  });
});

describe('TC-3523: SW1’s table is what the IGMP messages that reached it taught it', () => {
  it('joining the host alone teaches SW1 nothing; its Report does, and its Leave undoes it', async () => {
    const scene = lesson();
    scene.setMembership(A, true);
    expect(scene.snooping()).toEqual([]);
    await scene.send();
    // Still flooded: B's copy was sent, and thrown away by B itself.
    expect(outcomeOf(scene)?.[1]).toEqual(['receiver-b', 'discarded', 'fa0/3', 'not-group-member']);
    await scene.announce(A, true);
    expect(scene.snooping()).toEqual([
      { vlanId: 10, multicastMac: '01:00:5e:01:02:03', ports: ['p2'] },
    ]);
    await scene.toggle(A, false);
    expect(scene.snooping()).toEqual([]);
  });

  it('a Report that cannot cross a cut link leaves the table empty', async () => {
    const scene = lesson();
    await scene.toggleEdge('e-ra');
    await scene.toggle(A, true);
    expect(scene.snooping()).toEqual([]);
  });
});
