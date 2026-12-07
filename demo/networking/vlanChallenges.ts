/**
 * Challenges for the VLAN lesson (REQ-449): goals reached with the lesson's
 * send and trunk buttons, each checked against what the simulation engine did
 * with the learner's last send — delivered or dropped, its path and why.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  accessVlanOf,
  arpAsks,
  askedIp,
  currentTrace,
  labelOf,
  packetBetween,
  packetEndsWith,
  packetPath,
  portCrossings,
  routerHops,
  sendKeeping,
  simChallenge,
} from './simChallengeKit';

/**
 * The lesson's send buttons, called by the page and by the tests alike: a
 * ping between two hosts, keeping what the devices learned, sent by
 * `sendPacket` (the page's, which sends under the failure state).
 */
export function vlanLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset'>,
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
) {
  return {
    sendBetween: async (srcNodeId: string, dstNodeId: string) => {
      const packet = packetBetween(topology, srcNodeId, dstNodeId, 'vlan-demo');
      if (!packet) return;
      await sendKeeping(engine, () => sendPacket(packet));
    },
  };
}

/** What the engine did with the last send, under the trunk's state. */
export interface VlanObservation {
  readonly trace: PacketTrace | null;
  readonly trunkDown: boolean;
  readonly topology: NetworkTopology;
}

/**
 * The engine's state as the lesson reads it. `learnerSent`: the trace on
 * screen comes from a send the learner made with the trunk as it is now.
 * Breaking or restoring the trunk re-sends the last packet (autoRecompute);
 * that re-send is shown, but no goal is reached by it (REQ-492).
 */
export function vlanObservation(
  state: SimulationState,
  topology: NetworkTopology,
  trunkDown: boolean,
  learnerSent: boolean,
): VlanObservation {
  return { trace: learnerSent ? currentTrace(state) : null, trunkDown, topology };
}

const trunkPortNames = (topology: NetworkTopology) =>
  topology.nodes.flatMap((node) =>
    (node.data.ports ?? []).filter((port) => port.vlanMode === 'trunk').map((port) => port.name),
  );

const senderAsk = (trace: PacketTrace) => arpAsks(trace, { by: trace.srcNodeId })[0];

/** A delivered packet that went up the trunk to the router and back down it. */
function crossesTrunkTwice(o: VlanObservation): PacketTrace | null {
  if (!o.trace || o.trace.status !== 'delivered') return null;
  const from = accessVlanOf(o.topology, o.trace.srcNodeId);
  const to = accessVlanOf(o.topology, o.trace.dstNodeId);
  if (from === undefined || to === undefined || from === to) return null;
  return portCrossings(o.trace, trunkPortNames(o.topology)) === 2 ? o.trace : null;
}

/**
 * With the trunk cut, a packet delivered on a path that touched neither the
 * router nor the trunk. The path is checked, not only the trunk's state: right
 * after the cut, the trace on screen can still be one the router delivered
 * before it (TC-3030).
 */
function staysLocal(o: VlanObservation): PacketTrace | null {
  const { trace, topology } = o;
  if (!o.trunkDown || !trace || trace.status !== 'delivered') return null;
  if (routerHops(trace, topology).length > 0) return null;
  return portCrossings(trace, trunkPortNames(topology)) === 0 ? trace : null;
}

function unanswered(o: VlanObservation): PacketTrace | null {
  return o.trace && packetEndsWith(o.trace, 'drop', 'arp-no-reply') ? o.trace : null;
}

export function vlanChallenges(observation: VlanObservation): Challenge[] {
  const { topology } = observation;
  const trunks = trunkPortNames(topology);
  const trunkName = [...new Set(trunks)].join(', ');
  const nameOf = (nodeId: string) => labelOf(topology, nodeId);
  const vlanOf = (hostId: string) => accessVlanOf(topology, hostId);

  return [
    simChallenge({
      id: 'cross-vlan',
      goal: {
        en: 'Get a packet delivered that crosses the trunk twice on its way.',
        ja: '途中でトランクを 2 回通るパケットを、相手に届けてください。',
      },
      hint: {
        en: 'A frame stays inside its VLAN. Which device can move a packet between two networks, and over which cable does it hear both VLANs?',
        ja: 'フレームは自分の VLAN から出ません。2 つのネットワークの間でパケットを運べるのはどの機器で、その機器はどのケーブルで両方の VLAN を聞いているでしょうか？',
      },
      placeholder: {
        en: 'A switch keeps each VLAN apart; only a router moves a packet from one to another.',
        ja: 'スイッチは VLAN どうしを分けたままにします。VLAN の間でパケットを運べるのはルータだけです。',
      },
      facts: crossesTrunkTwice(observation),
      why: (trace) => {
        const src = nameOf(trace.srcNodeId);
        const dst = nameOf(trace.dstNodeId);
        const from = vlanOf(trace.srcNodeId);
        const to = vlanOf(trace.dstNodeId);
        const ask = senderAsk(trace);
        const gateway = (ask && askedIp(ask)) ?? '';
        const routed = routerHops(trace, topology)[0];
        const router = routed ? nameOf(routed.nodeId) : '';
        const crossings = portCrossings(trace, trunks);
        return {
          en: `${src} (VLAN ${from}) asked by ARP for ${gateway}, its router, not for ${dst}. ${router} took the packet in on ${routed?.ingressInterfaceName} (VLAN ${from}) and sent it out on ${routed?.egressInterfaceName} (VLAN ${to}), so it crossed the trunk ${trunkName} ${crossings} times: up to ${router} tagged VLAN ${from}, back down from ${router} tagged VLAN ${to}. The switch never moves a frame between VLANs itself.`,
          ja: `${src}（VLAN ${from}）は ARP で、${dst} ではなく自分のルータ ${gateway} をたずねました。${router} はパケットを ${routed?.ingressInterfaceName}（VLAN ${from}）で受け取り、${routed?.egressInterfaceName}（VLAN ${to}）から送り出しました。そのためパケットはトランク ${trunkName} を ${crossings} 回通っています。${router} へ向かうときは VLAN ${from} の札、${router} から出るときは VLAN ${to} の札が付いていました。スイッチ自身が VLAN の間でフレームを運ぶことはありません。`,
        };
      },
    }),
    simChallenge({
      id: 'stays-local',
      goal: {
        en: 'With the trunk cut, still get a packet delivered.',
        ja: 'トランクを切ったまま、パケットを届けてください。',
      },
      hint: {
        en: 'Which traffic never needs the router, and so never needs the trunk?',
        ja: 'ルータを必要としない、つまりトランクも必要としない通信はどれでしょうか？',
      },
      placeholder: {
        en: 'Inside one VLAN the switch delivers by itself; the router is not on the path.',
        ja: '同じ VLAN の中なら、スイッチだけで届きます。ルータは経路に入りません。',
      },
      facts: staysLocal(observation),
      why: (trace) => {
        const at = trace.hops.find((hop) => hop.event === 'forward' && !!hop.ingressInterfaceName);
        const route = packetPath(trace, topology).join(' → ');
        return {
          en: `The packet went ${route}, in by ${at?.ingressInterfaceName} and out by ${at?.egressInterfaceName}, both ports of VLAN ${vlanOf(trace.srcNodeId)}. The router is not on that path, so the cut trunk did not matter.`,
          ja: `パケットは ${route} と進み、${at?.nodeLabel} では ${at?.ingressInterfaceName} から入って ${at?.egressInterfaceName} から出ました。どちらも VLAN ${vlanOf(trace.srcNodeId)} のポートです。ルータはこの経路に入らないので、トランクが切れていても関係ありません。`,
        };
      },
    }),
    simChallenge({
      id: 'no-answer',
      goal: {
        en: 'Make A1’s ARP question go unanswered, so nothing is sent.',
        ja: 'A1 の ARP の質問にだれも答えず、何も送られないようにしてください。',
      },
      hint: {
        en: 'For an address on another network, whom does A1 ask for, and where must that device’s answer come from?',
        ja: '別のネットワークのアドレスに送るとき、A1 はだれをたずね、その答えはどこを通って返ってくるはずでしょうか？',
      },
      placeholder: {
        en: 'A host asks by ARP only inside its own VLAN, and the router is reached only over the trunk.',
        ja: 'ホストの ARP は自分の VLAN の中にしか届かず、ルータへはトランクを通るしかありません。',
      },
      facts: unanswered(observation),
      why: (trace) => {
        const src = nameOf(trace.srcNodeId);
        const dstIp = trace.hops[0]?.dstIp ?? '';
        const ask = senderAsk(trace);
        const asked = (ask && askedIp(ask)) ?? '';
        const heard = (ask?.flood?.copies ?? []).map((copy) => nameOf(copy.toNodeId));
        return {
          en: `${dstIp} is on another network, so ${src} asked by ARP for its router, ${asked}, not for ${dstIp}. The question stays in VLAN ${vlanOf(trace.srcNodeId)}: ${heard.length > 0 ? `only ${heard.join(', ')} heard it, and threw it away` : 'nobody heard it'}. The router is reached only over the trunk, which is down, so nobody answered and nothing was sent.`,
          ja: `${dstIp} は別のネットワークなので、${src} は ${dstIp} ではなく自分のルータ ${asked} を ARP でたずねました。この質問は VLAN ${vlanOf(trace.srcNodeId)} の中にしか届きません。${heard.length > 0 ? `聞いたのは ${heard.join('、')} だけで、自分あてではないので捨てました。` : 'だれにも届きませんでした。'}ルータへはトランクを通るしかなく、そのトランクが切れているので、だれも答えず、何も送られませんでした。`,
        };
      },
    }),
  ];
}
