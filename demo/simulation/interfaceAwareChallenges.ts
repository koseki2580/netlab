/**
 * Challenges for the interface-aware forwarding lesson (REQ-449): reached by
 * what the simulation engine did with the learner's sends — the interfaces
 * R1's hops name on each trace — not by a model of the controls.
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketHop, PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  currentTrace,
  labelOf,
  routerHops,
  sendKeeping,
  simChallenge,
} from '../networking/simChallengeKit';

let packetSequence = 0;

/** The addresses a client can send to: the other client's, and R1's on each side. */
export const INTERFACE_AWARE_DESTINATIONS = [
  { ip: '192.168.1.10', nodeId: 'client-a', label: 'Client A' },
  { ip: '10.0.0.10', nodeId: 'client-b', label: 'Client B' },
  { ip: '192.168.1.1', nodeId: 'router-1', label: 'R1 eth0' },
  { ip: '10.0.0.1', nodeId: 'router-1', label: 'R1 eth1' },
] as const;

/**
 * The lesson's packet: a TCP SYN to port 80 from a client to an address; null
 * if the sender has no IP or the address belongs to no device of the lesson.
 */
export function interfaceAwarePacket(
  topology: NetworkTopology,
  srcNodeId: string,
  dstIp: string,
): InFlightPacket | null {
  const srcIp = topology.nodes.find((node) => node.id === srcNodeId)?.data.ip;
  const dstNodeId = INTERFACE_AWARE_DESTINATIONS.find((entry) => entry.ip === dstIp)?.nodeId;
  if (typeof srcIp !== 'string' || !dstNodeId || dstNodeId === srcNodeId) return null;

  packetSequence += 1;
  return {
    id: `pkt-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: 12345,
          dstPort: 80,
          seq: 0,
          ack: 0,
          flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: 'GET / HTTP/1.1' },
        },
      },
    },
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/** The lesson's send button (from a client, to an address), called by the page and by the tests alike. */
export function interfaceAwareLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset'>,
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
) {
  return {
    /** Each send keeps the earlier traces and what each device learned. */
    sendTo: async (srcNodeId: string, dstIp: string) => {
      const packet = interfaceAwarePacket(topology, srcNodeId, dstIp);
      if (!packet) return;
      await sendKeeping(engine, () => sendPacket(packet));
    },
  };
}

/** What the engine did with the learner's last send: the trace on screen. */
export interface InterfaceAwareObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function interfaceAwareObservation(
  state: SimulationState,
  topology: NetworkTopology,
): InterfaceAwareObservation {
  return { trace: currentTrace(state), topology };
}

/** A delivered trace's first router hop that names both of its interfaces. */
function routerCrossing(trace: PacketTrace, topology: NetworkTopology): PacketHop | null {
  if (trace.status !== 'delivered') return null;
  const hop = routerHops(trace, topology)[0];
  return hop?.ingressInterfaceName && hop.egressInterfaceName ? hop : null;
}

/** The last send left R1 by eth0. */
function leftByEth0(observation: InterfaceAwareObservation) {
  const { trace, topology } = observation;
  const hop = trace && routerCrossing(trace, topology);
  return trace && hop?.egressInterfaceName === 'eth0' ? { trace, hop } : null;
}

/** The last send, from Client B to an address on eth0's network, was kept by R1 itself. */
function keptByRouter(observation: InterfaceAwareObservation) {
  const { trace, topology } = observation;
  if (!trace || trace.status !== 'delivered' || trace.srcNodeId !== 'client-b') return null;
  const end = trace.hops[trace.hops.length - 1];
  const router = topology.nodes.find((node) => node.id === end?.nodeId);
  if (!end || end.event !== 'deliver' || router?.data.role !== 'router') return null;
  const owned = router.data.interfaces?.find((port) => port.ipAddress === end.dstIp);
  // Client B's link is the router's other interface: the packet came in there.
  const arrived = router.data.interfaces?.find((port) => port.name !== owned?.name)?.name;
  if (!owned || owned.name !== 'eth0' || !arrived) return null;
  return {
    router: router.data.label,
    dstIp: end.dstIp,
    port: owned.name,
    prefix: owned.prefixLength,
    arrived,
  };
}

export function interfaceAwareChallenges(observation: InterfaceAwareObservation): Challenge[] {
  const nameOf = (nodeId: string) => labelOf(observation.topology, nodeId);
  const route = (hop: PacketHop) => hop.routingDecision?.winner?.destination ?? hop.dstIp;

  return [
    simChallenge({
      id: 'reverse-exit',
      goal: {
        en: 'Send a packet that R1 sends out of eth0.',
        ja: 'R1 が eth0 から送り出すパケットを送ってください。',
      },
      hint: {
        en: 'R1 picks the exit interface from the destination address alone. Which network sits behind eth0?',
        ja: 'R1 は出口のインタフェースを宛先アドレスだけで選びます。eth0 の先には、どのネットワークがあるでしょうか？',
      },
      placeholder: {
        en: 'A router chooses the exit interface by looking up the destination in its route table; where the packet came in does not decide it.',
        ja: 'ルータは宛先を経路表で引いて出口のインタフェースを選びます。パケットがどこから入ってきたかでは決まりません。',
      },
      facts: leftByEth0(observation),
      why: ({ trace, hop }) => {
        const sent = `${nameOf(trace.srcNodeId)} → ${nameOf(trace.dstNodeId)}`;
        return {
          en: `${hop.nodeLabel} chose the exit by the destination: ${sent} came in on ${hop.ingressInterfaceName} and left on ${hop.egressInterfaceName}, because ${hop.dstIp} matched ${route(hop)}, the network on ${hop.egressInterfaceName}. The way in played no part: the way in and the way out are looked up separately, so the two directions mirror each other.`,
          ja: `${hop.nodeLabel} は宛先で出口を選びました。${sent} は ${hop.ingressInterfaceName} から入り、${hop.egressInterfaceName} から出ました。${hop.dstIp} が ${hop.egressInterfaceName} の先のネットワーク ${route(hop)} に一致したからです。どこから入ったかは関係ありません。入口と出口は別々に決まるので、行きと帰りは左右反対になります。`,
        };
      },
    }),
    simChallenge({
      id: 'router-keeps',
      goal: {
        en: 'From Client B, send to an address on Client A’s network (192.168.1.0/24) that R1 keeps instead of sending out of eth0.',
        ja: 'Client B から Client A のネットワーク（192.168.1.0/24）のアドレスへ送り、R1 が eth0 から送り出さずに自分で受け取るようにしてください。',
      },
      hint: {
        en: 'Before R1 looks up a route, it checks one thing about the destination. Which addresses in 192.168.1.0/24 does R1 hold itself?',
        ja: 'R1 は経路を引く前に、宛先について 1 つ確かめます。192.168.1.0/24 の中で、R1 自身が持っているアドレスはどれでしょうか？',
      },
      placeholder: {
        en: 'A router first checks whether the destination is one of its own addresses; only if not does it forward.',
        ja: 'ルータは、まず宛先が自分のアドレスかどうかを確かめます。違うときだけ転送します。',
      },
      facts: keptByRouter(observation),
      why: ({ router, dstIp, port, prefix, arrived }) => ({
        en: `${dstIp} is in the network behind ${port}, but it is ${router}’s own address on ${port} (/${prefix}). ${router} checks its own addresses before its route table, so it took the packet in itself, though it arrived on ${arrived}: no route lookup, no exit interface.`,
        ja: `${dstIp} は ${port} の先のネットワークにありますが、${router} 自身が ${port} に持つアドレス（/${prefix}）です。${router} は経路表より先に自分のアドレスを確かめるので、パケットが ${arrived} から届いても、自分で受け取りました。経路の検索も、出口のインタフェースもありません。`,
      }),
    }),
  ];
}

/** Which interface does R1 send the packet out of (REQ-692)? */
export const EXIT_OPTIONS = [
  { id: 'eth0', label: { en: 'eth0', ja: 'eth0' } },
  { id: 'eth1', label: { en: 'eth1', ja: 'eth1' } },
  {
    id: 'kept',
    label: { en: 'Neither: R1 keeps the packet', ja: 'どちらでもない：R1 が自分で受け取る' },
  },
] as const;

/** What R1 did with the send on screen: the interface it left by, or `kept`. */
export function exitAnswer(observation: InterfaceAwareObservation): string | undefined {
  const { trace, topology } = observation;
  if (!trace || trace.status !== 'delivered') return undefined;
  return routerCrossing(trace, topology)?.egressInterfaceName ?? 'kept';
}

/** Why R1 did it, from the route the hop recorded or the address R1 holds. */
export function exitWhy(observation: InterfaceAwareObservation): Bilingual | undefined {
  const { trace, topology } = observation;
  if (!trace || trace.status !== 'delivered') return undefined;
  const hop = routerCrossing(trace, topology);
  if (hop) {
    const route = hop.routingDecision?.winner?.destination ?? hop.dstIp;
    return {
      en: `${hop.dstIp} matches ${route} in R1’s route table, and that network is on ${hop.egressInterfaceName}. The packet came in on ${hop.ingressInterfaceName}, but R1 looked only at the destination.`,
      ja: `${hop.dstIp} は R1 の経路表の ${route} に一致し、そのネットワークは ${hop.egressInterfaceName} の先にあります。パケットは ${hop.ingressInterfaceName} から入りましたが、R1 が見たのは宛先だけです。`,
    };
  }
  const end = trace.hops[trace.hops.length - 1];
  const port = topology.nodes
    .find((node) => node.id === end?.nodeId)
    ?.data.interfaces?.find((candidate) => candidate.ipAddress === end?.dstIp);
  if (!end || !port) return undefined;
  return {
    en: `${end.dstIp} is R1’s own address on ${port.name}. R1 checks its own addresses before its route table, so it took the packet in and sent nothing out.`,
    ja: `${end.dstIp} は R1 自身が ${port.name} に持つアドレスです。R1 は経路表より先に自分のアドレスを確かめるので、パケットを受け取り、どこへも送り出しませんでした。`,
  };
}
