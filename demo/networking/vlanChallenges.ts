/**
 * Challenges for the VLAN lesson (REQ-449): goals reached with the lesson's
 * send and trunk buttons, each checked against what the simulation engine did
 * with the learner's last send — delivered or dropped, its path and why.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { PacketHop, PacketTrace, SimulationState } from '../../src/types/simulation';
import { packetEnd } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

/** What the engine did with the last send, under the trunk's state. */
export interface VlanObservation {
  readonly trace: PacketTrace | null;
  readonly trunkDown: boolean;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function vlanObservation(
  state: SimulationState,
  topology: NetworkTopology,
  trunkDown: boolean,
): VlanObservation {
  return {
    trace: state.traces.find((trace) => trace.packetId === state.currentTraceId) ?? null,
    trunkDown,
    topology,
  };
}

const labelOf = (topology: NetworkTopology, nodeId: string) =>
  topology.nodes.find((node) => node.id === nodeId)?.data.label ?? nodeId;

/** The VLAN of the access port a host is plugged into. */
function vlanOf(topology: NetworkTopology, hostId: string): number | undefined {
  for (const edge of topology.edges) {
    const [switchId, portId] =
      edge.source === hostId
        ? [edge.target, edge.targetHandle]
        : edge.target === hostId
          ? [edge.source, edge.sourceHandle]
          : [undefined, undefined];
    if (!switchId) continue;
    const port = topology.nodes
      .find((node) => node.id === switchId)
      ?.data.ports?.find((candidate) => candidate.id === portId);
    if (port?.vlanMode === 'access') return port.accessVlan;
  }
  return undefined;
}

const trunkPortNames = (topology: NetworkTopology) =>
  topology.nodes.flatMap((node) =>
    (node.data.ports ?? []).filter((port) => port.vlanMode === 'trunk').map((port) => port.name),
  );

const isRouter = (topology: NetworkTopology, nodeId: string) =>
  topology.nodes.find((node) => node.id === nodeId)?.data.role === 'router';

/** The devices the packet passed, in order, without the ARP exchanges beside its path. */
function path(topology: NetworkTopology, trace: PacketTrace): string[] {
  const nodes = trace.hops
    .filter((hop) => hop.event !== 'arp-request' && hop.event !== 'arp-reply')
    .map((hop) => hop.nodeId);
  return nodes.filter((id, at) => id !== nodes[at - 1]).map((id) => labelOf(topology, id));
}

const senderAsk = (trace: PacketTrace): PacketHop | undefined =>
  trace.hops.find((hop) => hop.event === 'arp-request' && hop.nodeId === trace.srcNodeId);

function crossesVlans(o: VlanObservation): o is VlanObservation & { trace: PacketTrace } {
  if (!o.trace || o.trace.status !== 'delivered') return false;
  const from = vlanOf(o.topology, o.trace.srcNodeId);
  const to = vlanOf(o.topology, o.trace.dstNodeId);
  return from !== undefined && to !== undefined && from !== to;
}

function staysLocal(o: VlanObservation): o is VlanObservation & { trace: PacketTrace } {
  return o.trunkDown && o.trace !== null && o.trace.status === 'delivered';
}

function unanswered(o: VlanObservation): o is VlanObservation & { trace: PacketTrace } {
  if (!o.trace) return false;
  const end = packetEnd(o.trace);
  return end?.event === 'drop' && end.reason === 'arp-no-reply';
}

export function vlanChallenges(observation: VlanObservation): Challenge[] {
  const { topology } = observation;
  const trunks = new Set(trunkPortNames(topology));
  const trunkName = [...trunks].join(', ');

  let crossWhy: Challenge['why'] = {
    en: 'A switch keeps each VLAN apart; only a router moves a packet from one to another.',
    ja: 'スイッチは VLAN どうしを分けたままにします。VLAN の間でパケットを運べるのはルータだけです。',
  };
  if (crossesVlans(observation)) {
    const { trace } = observation;
    const src = labelOf(topology, trace.srcNodeId);
    const dst = labelOf(topology, trace.dstNodeId);
    const from = vlanOf(topology, trace.srcNodeId);
    const to = vlanOf(topology, trace.dstNodeId);
    const gateway = senderAsk(trace)?.arpFrame?.payload.targetIp ?? '';
    const routed = trace.hops.find(
      (hop) => hop.event === 'forward' && isRouter(topology, hop.nodeId),
    );
    const router = routed ? labelOf(topology, routed.nodeId) : '';
    const crossings = trace.hops.filter(
      (hop) =>
        hop.event === 'forward' &&
        (trunks.has(hop.ingressInterfaceName ?? '') || trunks.has(hop.egressInterfaceName ?? '')),
    ).length;
    crossWhy = {
      en: `${src} (VLAN ${from}) asked by ARP for ${gateway}, its router, not for ${dst}. ${router} took the packet in on ${routed?.ingressInterfaceName} (VLAN ${from}) and sent it out on ${routed?.egressInterfaceName} (VLAN ${to}), so it crossed the trunk ${trunkName} ${crossings} times: up in VLAN ${from}, back down in VLAN ${to}. The switch never moves a frame between VLANs itself.`,
      ja: `${src}（VLAN ${from}）は ARP で、${dst} ではなく自分のルータ ${gateway} をたずねました。${router} はパケットを ${routed?.ingressInterfaceName}（VLAN ${from}）で受け取り、${routed?.egressInterfaceName}（VLAN ${to}）から送り出しました。そのためパケットはトランク ${trunkName} を ${crossings} 回通っています。行きは VLAN ${from}、帰りは VLAN ${to} です。スイッチ自身が VLAN の間でフレームを運ぶことはありません。`,
    };
  }

  let localWhy: Challenge['why'] = {
    en: 'Inside one VLAN the switch delivers by itself; the router is not on the path.',
    ja: '同じ VLAN の中なら、スイッチだけで届きます。ルータは経路に入りません。',
  };
  if (staysLocal(observation)) {
    const { trace } = observation;
    const at = trace.hops.find((hop) => hop.event === 'forward' && !!hop.ingressInterfaceName);
    const route = path(topology, trace).join(' → ');
    localWhy = {
      en: `The packet went ${route}, in by ${at?.ingressInterfaceName} and out by ${at?.egressInterfaceName}, both ports of VLAN ${vlanOf(topology, trace.srcNodeId)}. The router is not on that path, so the cut trunk did not matter.`,
      ja: `パケットは ${route} と進み、SW1 では ${at?.ingressInterfaceName} から入って ${at?.egressInterfaceName} から出ました。どちらも VLAN ${vlanOf(topology, trace.srcNodeId)} のポートです。ルータはこの経路に入らないので、トランクが切れていても関係ありません。`,
    };
  }

  let answerWhy: Challenge['why'] = {
    en: 'A host asks by ARP only inside its own VLAN, and the router is reached only over the trunk.',
    ja: 'ホストの ARP は自分の VLAN の中にしか届かず、ルータへはトランクを通るしかありません。',
  };
  if (unanswered(observation)) {
    const { trace } = observation;
    const src = labelOf(topology, trace.srcNodeId);
    const dstIp = trace.hops[0]?.dstIp ?? '';
    const ask = senderAsk(trace);
    const asked = ask?.arpFrame?.payload.targetIp ?? '';
    const heard = (ask?.flood?.copies ?? []).map((copy) => labelOf(topology, copy.toNodeId));
    answerWhy = {
      en: `${dstIp} is on another network, so ${src} asked by ARP for its router, ${asked}, not for ${dstIp}. The question stays in VLAN ${vlanOf(topology, trace.srcNodeId)}: ${heard.length > 0 ? `only ${heard.join(', ')} heard it, and threw it away` : 'nobody heard it'}. The router is reached only over the trunk, which is down, so nobody answered and nothing was sent.`,
      ja: `${dstIp} は別のネットワークなので、${src} は ${dstIp} ではなく自分のルータ ${asked} を ARP でたずねました。この質問は VLAN ${vlanOf(topology, trace.srcNodeId)} の中にしか届きません。${heard.length > 0 ? `聞いたのは ${heard.join('、')} だけで、自分あてではないので捨てました。` : 'だれにも届きませんでした。'}ルータへはトランクを通るしかなく、そのトランクが切れているので、だれも答えず、何も送られませんでした。`,
    };
  }

  return [
    {
      id: 'cross-vlan',
      goal: {
        en: 'Get a packet from VLAN 10 delivered to a host in VLAN 20.',
        ja: 'VLAN 10 から送ったパケットを、VLAN 20 のホストに届けてください。',
      },
      hint: {
        en: 'A frame stays inside its VLAN. Which device can move a packet between two networks, and over which cable does it hear both VLANs?',
        ja: 'フレームは自分の VLAN から出ません。2 つのネットワークの間でパケットを運べるのはどの機器で、その機器はどのケーブルで両方の VLAN を聞いているでしょうか？',
      },
      reached: crossesVlans(observation),
      why: crossWhy,
    },
    {
      id: 'stays-local',
      goal: {
        en: 'With the trunk cut, still get a packet delivered.',
        ja: 'トランクを切ったまま、パケットを届けてください。',
      },
      hint: {
        en: 'Which traffic never needs the router, and so never needs the trunk?',
        ja: 'ルータを必要としない、つまりトランクも必要としない通信はどれでしょうか？',
      },
      reached: staysLocal(observation),
      why: localWhy,
    },
    {
      id: 'no-answer',
      goal: {
        en: 'Make A1’s ARP question go unanswered, so nothing is sent.',
        ja: 'A1 の ARP の質問にだれも答えず、何も送られないようにしてください。',
      },
      hint: {
        en: 'For an address on another network, whom does A1 ask for, and where must that device’s answer come from?',
        ja: '別のネットワークのアドレスに送るとき、A1 はだれをたずね、その答えはどこを通って返ってくるはずでしょうか？',
      },
      reached: unanswered(observation),
      why: answerWhy,
    },
  ];
}
