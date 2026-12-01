/**
 * Challenges for the interface-aware forwarding lesson (REQ-449): reached by
 * what the simulation engine did with the learner's sends — the interfaces
 * R1's hops name on each trace — not by a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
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

/** The lesson's packet: a TCP SYN to port 80 from one client to the other; null if either has no IP. */
export function interfaceAwarePacket(
  topology: NetworkTopology,
  srcNodeId: string,
  dstNodeId: string,
): InFlightPacket | null {
  const srcIp = topology.nodes.find((node) => node.id === srcNodeId)?.data.ip;
  const dstIp = topology.nodes.find((node) => node.id === dstNodeId)?.data.ip;
  if (typeof srcIp !== 'string' || typeof dstIp !== 'string') return null;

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

/** The lesson's send buttons ("Send A to B", "Send B to A"), called by the page and by the tests alike. */
export function interfaceAwareLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset'>,
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
) {
  return {
    /** Each send keeps the earlier traces and what each device learned. */
    sendBetween: async (srcNodeId: string, dstNodeId: string) => {
      const packet = interfaceAwarePacket(topology, srcNodeId, dstNodeId);
      if (!packet) return;
      await sendKeeping(engine, () => sendPacket(packet));
    },
  };
}

/** What the engine did: the trace on screen and the earlier ones it kept. */
export interface InterfaceAwareObservation {
  readonly trace: PacketTrace | null;
  readonly traces: readonly PacketTrace[];
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function interfaceAwareObservation(
  state: SimulationState,
  topology: NetworkTopology,
): InterfaceAwareObservation {
  return { trace: currentTrace(state), traces: state.traces, topology };
}

/** A delivered trace's first router hop that names both of its interfaces. */
function routerCrossing(trace: PacketTrace, topology: NetworkTopology): PacketHop | null {
  if (trace.status !== 'delivered') return null;
  const hop = routerHops(trace, topology)[0];
  return hop?.ingressInterfaceName && hop.egressInterfaceName ? hop : null;
}

/** The send on screen left a router by the interface an earlier send in the other direction came in on. */
function leftByEarlierIngress(observation: InterfaceAwareObservation) {
  const { trace, traces, topology } = observation;
  const now = trace && routerCrossing(trace, topology);
  if (!trace || !now) return null;
  for (const candidate of traces) {
    if (candidate.packetId === trace.packetId || candidate.srcNodeId === trace.srcNodeId) continue;
    const before = routerCrossing(candidate, topology);
    if (before?.nodeId === now.nodeId && before.ingressInterfaceName === now.egressInterfaceName) {
      return { trace, now, earlier: candidate, before };
    }
  }
  return null;
}

export function interfaceAwareChallenges(observation: InterfaceAwareObservation): Challenge[] {
  const nameOf = (nodeId: string) => labelOf(observation.topology, nodeId);
  const route = (hop: PacketHop) => hop.routingDecision?.winner?.destination ?? hop.dstIp;

  return [
    simChallenge({
      id: 'reverse-exit',
      goal: {
        en: 'Make R1 send a packet out of the interface the A → B packet came in on.',
        ja: 'A → B のパケットが入ってきたインタフェースから、R1 がパケットを送り出すようにしてください。',
      },
      hint: {
        en: 'R1 picks the exit interface from the destination address alone. Whose network sits behind the interface A → B came in on?',
        ja: 'R1 は出口のインタフェースを宛先アドレスだけで選びます。A → B が入ってきたインタフェースの先には、誰のネットワークがあるでしょうか？',
      },
      placeholder: {
        en: 'A router chooses the exit interface by looking up the destination in its route table; where the packet came in does not decide it.',
        ja: 'ルータは宛先を経路表で引いて出口のインタフェースを選びます。パケットがどこから入ってきたかでは決まりません。',
      },
      facts: leftByEarlierIngress(observation),
      why: ({ trace, now, earlier, before }) => {
        const router = now.nodeLabel;
        const there = `${nameOf(earlier.srcNodeId)} → ${nameOf(earlier.dstNodeId)}`;
        const back = `${nameOf(trace.srcNodeId)} → ${nameOf(trace.dstNodeId)}`;
        return {
          en: `${router} chooses the exit by the destination: ${there} came in on ${before.ingressInterfaceName} and left on ${before.egressInterfaceName}, matching ${route(before)}; ${back} came in on ${now.ingressInterfaceName} and left on ${now.egressInterfaceName}, because ${now.dstIp} matched ${route(now)}, the network on ${now.egressInterfaceName}. The way in and the way out are looked up separately, so the two directions mirror each other.`,
          ja: `${router} は宛先で出口を選びます。${there} は ${before.ingressInterfaceName} から入って ${before.egressInterfaceName} から出ました（${route(before)} に一致）。${back} は ${now.ingressInterfaceName} から入って ${now.egressInterfaceName} から出ました。${now.dstIp} が ${now.egressInterfaceName} の先のネットワーク ${route(now)} に一致したからです。入口と出口は別々に決まるので、行きと帰りは左右反対になります。`,
        };
      },
    }),
  ];
}
