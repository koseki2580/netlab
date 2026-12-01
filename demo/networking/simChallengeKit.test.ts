/**
 * TC-2840..TC-2843, TC-2914..TC-2917: the shared kit for challenges the
 * simulation engine checks (REQ-449). Every assertion runs against the real
 * engine, headless, on lesson topologies (ARP, VLAN, STP, RSTP, IPv6, failure).
 */
import { describe, expect, it, vi } from 'vitest';
import { basicArp } from '../../src/scenarios';
import { FAILURE_SIM_DEMO_TOPOLOGY } from '../simulation/FailureSimDemo';
import { buildIpv6DualStackTopology } from './Ipv6Demo';
import { withLinkCut } from './rstpLesson';
import {
  accessVlanOf,
  anyLinkDown,
  arpAsks,
  askedIp,
  blockedPortsOf,
  currentTrace,
  failoverHop,
  ndpAsks,
  packetBetween,
  packetEndsWith,
  packetPath,
  portCrossings,
  portLabel,
  rootBridgeOf,
  routerHops,
  sendFresh,
  sendKeeping,
  simChallenge,
  solicitedTarget,
} from './simChallengeKit';
import { simHarness, withSpanningTree } from './simHarness';
import { buildTopology, DEFAULT_PRIORITIES, markSpanningTreeLinks } from './StpLoopDemo';
import { VLAN_DEMO_TOPOLOGY } from './VlanDemo';

const SERVER_IP = '203.0.113.10';
const TRUNK = 'e-trunk';

function vlanSend(harness: ReturnType<typeof simHarness>, src: string, dst: string) {
  return sendKeeping(harness.engine, () =>
    harness.sendPacket(packetBetween(harness.topology, src, dst)!),
  );
}

describe('TC-2840: the headless harness runs the real engine under a failure state, and re-sends the last packet when a link is toggled', () => {
  it('shows no trace before anything is sent, and toggling a link then sends nothing', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    expect(currentTrace(harness.state())).toBeNull();
    await harness.toggleEdge(TRUNK);
    expect(harness.isEdgeDown(TRUNK)).toBe(true);
    expect(currentTrace(harness.state())).toBeNull();
  });

  it('a cut link drops the last packet on re-send; restoring it delivers again', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    await vlanSend(harness, 'host-a1', 'host-b1');
    expect(currentTrace(harness.state())?.status).toBe('delivered');

    await harness.toggleEdge(TRUNK);
    const cut = currentTrace(harness.state());
    expect(cut?.status).toBe('dropped');
    expect(cut?.srcNodeId).toBe('host-a1');
    expect(cut?.dstNodeId).toBe('host-b1');

    await harness.toggleEdge(TRUNK);
    expect(harness.isEdgeDown(TRUNK)).toBe(false);
    expect(currentTrace(harness.state())?.status).toBe('delivered');
  });

  it('a packet sent while the link is down is sent under that failure', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    await harness.toggleEdge(TRUNK);
    await vlanSend(harness, 'host-a1', 'host-b1');
    expect(currentTrace(harness.state())?.status).toBe('dropped');
    await vlanSend(harness, 'host-a1', 'host-a2');
    expect(currentTrace(harness.state())?.status).toBe('delivered');
  });
});

describe('TC-2841: the page actions send fresh (every device asks again) or keeping what the devices learned', () => {
  it('a send that keeps the tables asks nothing; a fresh send asks again', async () => {
    const harness = simHarness(basicArp.topology);
    const ping = () => harness.engine.ping('client-1', SERVER_IP);

    await sendFresh(harness.engine, ping);
    expect(arpAsks(currentTrace(harness.state())!).length).toBeGreaterThan(0);

    await sendKeeping(harness.engine, ping);
    const kept = currentTrace(harness.state())!;
    expect(kept.status).toBe('delivered');
    expect(arpAsks(kept)).toEqual([]);

    await sendFresh(harness.engine, ping);
    expect(arpAsks(currentTrace(harness.state())!).length).toBeGreaterThan(0);
  });

  it('packetBetween addresses a packet from the two devices’ IPs, a new id each time; null without an IP', () => {
    const first = packetBetween(VLAN_DEMO_TOPOLOGY, 'host-a1', 'host-b1')!;
    const second = packetBetween(VLAN_DEMO_TOPOLOGY, 'host-a1', 'host-b1')!;
    const ip = (id: string) => VLAN_DEMO_TOPOLOGY.nodes.find((n) => n.id === id)!.data.ip;
    expect(first.frame.payload.srcIp).toBe(ip('host-a1'));
    expect(first.frame.payload.dstIp).toBe(ip('host-b1'));
    expect(first.id).not.toBe(second.id);
    expect(packetBetween(VLAN_DEMO_TOPOLOGY, 'host-a1', 'switch-1')).toBeNull();
    expect(packetBetween(VLAN_DEMO_TOPOLOGY, 'host-a1', 'nowhere')).toBeNull();
  });
});

describe('TC-2842: the trace predicates read who asked, routers, port crossings, the end and the path from the engine’s trace', () => {
  it('who ARP-asked for which IP, on a routed send', async () => {
    const harness = simHarness(basicArp.topology);
    await sendFresh(harness.engine, () => harness.engine.ping('client-1', SERVER_IP));
    const trace = currentTrace(harness.state())!;
    expect(arpAsks(trace, { by: 'client-1' }).map(askedIp)).toEqual(['10.0.0.1']);
    expect(arpAsks(trace, { forIp: SERVER_IP }).map((hop) => hop.nodeId)).toEqual(['router-1']);
    expect(routerHops(trace, harness.topology).every((hop) => hop.nodeId === 'router-1')).toBe(
      true,
    );
    expect(routerHops(trace, harness.topology).length).toBeGreaterThan(0);
  });

  it('crossings of a named port and the path without ARP hops, across VLANs', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    await vlanSend(harness, 'host-a1', 'host-b1');
    const trace = currentTrace(harness.state())!;
    expect(portCrossings(trace, ['fa0/24'])).toBe(2);
    expect(portCrossings(trace, ['fa0/2'])).toBe(0);
    expect(packetPath(trace, harness.topology)).toEqual(['A1', 'SW1', 'R1', 'SW1', 'B1']);
    expect(packetEndsWith(trace, 'deliver')).toBe(true);
    expect(packetEndsWith(trace, 'drop')).toBe(false);
  });

  it('the end reason: an unanswered ARP with the trunk cut, not a delivery', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    await harness.toggleEdge(TRUNK);
    await vlanSend(harness, 'host-a1', 'host-b1');
    const trace = currentTrace(harness.state())!;
    expect(packetEndsWith(trace, 'drop', 'arp-no-reply')).toBe(true);
    expect(packetEndsWith(trace, 'drop', 'ttl-exceeded')).toBe(false);
  });

  it('a host’s access VLAN comes from the topology; a device on no access port has none', () => {
    expect(accessVlanOf(VLAN_DEMO_TOPOLOGY, 'host-a1')).toBe(10);
    expect(accessVlanOf(VLAN_DEMO_TOPOLOGY, 'host-b1')).toBe(20);
    expect(accessVlanOf(VLAN_DEMO_TOPOLOGY, 'router-1')).toBeUndefined();
  });
});

describe('TC-2843: a challenge shows a placeholder why until the engine’s facts reach it, then the why built from those facts', () => {
  const spec = {
    id: 'delivered',
    goal: { en: 'Deliver it.', ja: '届けてください。' },
    hint: { en: 'Which way?', ja: 'どの道でしょうか？' },
    placeholder: { en: 'A router moves it.', ja: 'ルータが運びます。' },
  };
  const why = (path: string[]) => ({ en: `It went ${path.join(' → ')}.`, ja: path.join(' → ') });

  it('is not reached, with the placeholder, before any send and on a near miss', async () => {
    const harness = simHarness(VLAN_DEMO_TOPOLOGY);
    const challenge = () => {
      const trace = currentTrace(harness.state());
      const facts =
        trace && packetEndsWith(trace, 'deliver') && trace.dstNodeId === 'host-b1'
          ? packetPath(trace, harness.topology)
          : null;
      return simChallenge({ ...spec, facts, why });
    };
    expect(challenge()).toMatchObject({ reached: false, why: spec.placeholder });
    await harness.toggleEdge(TRUNK);
    await vlanSend(harness, 'host-a1', 'host-b1');
    expect(challenge()).toMatchObject({ reached: false, why: spec.placeholder });

    await harness.toggleEdge(TRUNK);
    const reached = challenge();
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toBe('It went A1 → SW1 → R1 → SW1 → B1.');
    expect(reached).toMatchObject({ id: 'delivered', goal: spec.goal, hint: spec.hint });
  });
});

describe('TC-2914: the trace on screen is the newest of those sharing the selected id', () => {
  it('two traces under one id (re-sends in one millisecond); currentTrace reads the newer', async () => {
    // An engine that names a re-sent packet `pkt-<ms>` gives two re-sends in one millisecond the
    // same id. The clock is held, and the shared id is set here too, so the case does not depend
    // on how the engine names re-sends.
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    try {
      const harness = simHarness(VLAN_DEMO_TOPOLOGY);
      await vlanSend(harness, 'host-a1', 'host-b1');
      await harness.toggleEdge(TRUNK);
      await harness.toggleEdge(TRUNK);
      const [, cut, restored] = harness.state().traces;
      expect([cut?.status, restored?.status]).toEqual(['dropped', 'delivered']);

      const id = 'pkt-1800000000000';
      const state = {
        ...harness.state(),
        traces: [cut!, restored!].map((trace) => ({ ...trace, packetId: id })),
        currentTraceId: id,
      };
      expect(currentTrace(state)?.status).toBe('delivered');
      expect(currentTrace({ ...state, currentTraceId: 'none' })).toBeNull();
    } finally {
      now.mockRestore();
    }
  });
});

describe('TC-2915: the spanning tree the page forwards by, and the root, blocked and disabled ports read from it', () => {
  const NO_DISABLED = { 'switch-a': [], 'switch-b': [], 'switch-c': [] };
  const stpTopology = () => markSpanningTreeLinks(buildTopology(DEFAULT_PRIORITIES, NO_DISABLED));

  it('without the spanning tree there is no root, nothing blocked and nothing down', () => {
    const plain = stpTopology();
    expect(rootBridgeOf(plain)).toBeNull();
    expect(blockedPortsOf(plain)).toEqual([]);
    expect(anyLinkDown(plain)).toBe(false);
  });

  it('with it, the lowest-priority switch is root and the one link on no best way is blocked', () => {
    const topology = withSpanningTree(stpTopology());
    expect(rootBridgeOf(topology)).toEqual({ label: 'Switch A', id: '4096/02:00:00:0a:00:01' });
    expect(blockedPortsOf(topology)).toEqual(['Switch C fa0/2 (→ Switch B)']);
    expect(anyLinkDown(topology)).toBe(false);
    expect(portLabel(topology, 'switch-a', 'ab')).toBe('Switch A fa0/1 (→ Switch B)');
  });

  it('a cut link is a disabled port, not a blocked one', () => {
    const topology = withSpanningTree(withLinkCut('switch-c', 'ca'));
    expect(anyLinkDown(topology)).toBe(true);
    expect(blockedPortsOf(topology)).toEqual([]);
  });

  it('the harness forwards by it: A → B goes straight over the A–B link', async () => {
    const harness = simHarness(withSpanningTree(stpTopology()));
    await sendKeeping(harness.engine, () =>
      harness.sendPacket(packetBetween(harness.topology, 'host-a', 'host-b')!),
    );
    const trace = currentTrace(harness.state())!;
    expect(packetPath(trace, harness.topology)).toEqual([
      'Host A',
      'Switch A',
      'Switch B',
      'Host B',
    ]);
  });
});

describe('TC-2916: ndpAsks reads the engine’s Neighbor Solicitations, as arpAsks reads ARP', () => {
  it('who solicited which address on an IPv6 echo', async () => {
    const harness = simHarness(buildIpv6DualStackTopology());
    await harness.engine.ping('client-1', '2001:db8:2::20');
    const trace = currentTrace(harness.state())!;
    expect(ndpAsks(trace).map(solicitedTarget)).toEqual(['2001:db8:1::1', '2001:db8:2::20']);
    expect(ndpAsks(trace, { by: 'client-1' }).map(solicitedTarget)).toEqual(['2001:db8:1::1']);
    expect(ndpAsks(trace, { forIp: '2001:db8:2::20' }).map((hop) => hop.nodeId)).toEqual([
      'router-1',
    ]);
    expect(arpAsks(trace)).toEqual([]);
  });
});

describe('TC-2917: failoverHop finds the router that gave up its best route for a fallback', () => {
  async function failureTrace(cut?: string) {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    const client = harness.topology.nodes.find((node) => node.data.role === 'client')!;
    const server = harness.topology.nodes.find((node) => node.data.role === 'server')!;
    await harness.sendPacket(packetBetween(harness.topology, client.id, server.id)!);
    if (cut) await harness.toggleEdge(cut);
    return currentTrace(harness.state())!;
  }

  it('none with nothing cut, nor with an unused link cut', async () => {
    expect(failoverHop(await failureTrace())).toBeUndefined();
    expect(failoverHop(await failureTrace('e3'))).toBeUndefined();
  });

  it('R-1, by its default route, when its best way is cut', async () => {
    const hop = failoverHop(await failureTrace('e2'));
    expect(hop?.nodeLabel).toBe('R-1');
    expect(hop?.routingDecision?.winner).toMatchObject({
      destination: '0.0.0.0/0',
      nextHop: '172.17.0.2',
    });
  });
});
