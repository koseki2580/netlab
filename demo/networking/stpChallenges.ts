/**
 * Challenges for the spanning-tree lesson (REQ-449): goals reached by sending,
 * each checked against what the simulation engine did on the learner's last
 * ping — the path its trace took — and the spanning tree the engine forwarded
 * by, not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  compareBridgeId,
  DEFAULT_BRIDGE_PRIORITY,
  formatBridgeId,
  makeBridgeId,
} from '../../src/layers/l2-datalink/stp/BridgeId';
import {
  anyLinkDown,
  currentTrace,
  labelOf,
  packetPath,
  portLabel,
  rootBridgeOf,
  sendKeeping,
  simChallenge,
} from './simChallengeKit';

// ── Engine setup and sends ───────────────────────────────────────────────────

let packetSequence = 0;

/** A ping between two hosts of the triangle, from the host's own MAC; null if either lacks an address. */
export function stpPingPacket(
  topology: NetworkTopology,
  srcNodeId: string,
  dstNodeId: string,
): InFlightPacket | null {
  const srcNode = topology.nodes.find((node) => node.id === srcNodeId);
  const dstNode = topology.nodes.find((node) => node.id === dstNodeId);
  const srcIp = srcNode?.data.ip;
  const dstIp = dstNode?.data.ip;
  const srcMac = srcNode?.data.mac;
  if (typeof srcIp !== 'string' || typeof dstIp !== 'string' || typeof srcMac !== 'string') {
    return null;
  }

  packetSequence += 1;
  return {
    id: `stp-ping-${srcNodeId}-${dstNodeId}-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
    frame: {
      layer: 'L2',
      srcMac,
      dstMac: '00:00:00:00:00:00',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 1,
        payload: {
          layer: 'L4',
          type: 8,
          code: 0,
          checksum: 0,
          identifier: 1,
          sequenceNumber: 1,
          data: 'stp-demo',
        },
      },
    },
  };
}

/**
 * The lesson's ping buttons (A → B, A → C, B → C), called by the page and by
 * the tests alike: each is sent again keeping what the switches learned.
 */
export function stpLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset'>,
  sendPacket: (packet: InFlightPacket) => Promise<unknown>,
  topology: NetworkTopology,
) {
  return {
    ping: async (srcNodeId: string, dstNodeId: string) => {
      const packet = stpPingPacket(topology, srcNodeId, dstNodeId);
      if (!packet) return;
      await sendKeeping(engine, () => sendPacket(packet));
    },
  };
}

// ── Facts from the engine's spanning tree ───────────────────────────────────

/** What the engine did: the trace on screen and the topology (with its spanning tree) it forwarded by. */
export interface StpObservation {
  readonly trace: PacketTrace | null;
  readonly topology: NetworkTopology;
}

export function stpObservation(state: SimulationState, topology: NetworkTopology): StpObservation {
  return { trace: currentTrace(state), topology };
}

/** A port in both languages: "Switch C fa0/2 (→ Switch B)", and in Japanese with full-width parentheses. */
export function portNames(topology: NetworkTopology, switchNodeId: string, portId: string) {
  const en = portLabel(topology, switchNodeId, portId);
  return { en, ja: en.replace(' (', '（').replace(/\)$/, '）') };
}

/**
 * Each port spanning tree blocks, with why it is that end of its link: the
 * engine's cost to the root at both ends and, on a tie, both bridge IDs.
 */
export function blockedPortReasons(topology: NetworkTopology) {
  const ports = [...(topology.stpStates?.values() ?? [])];
  const bridgeIdOf = (switchNodeId: string) => {
    const node = topology.nodes.find((candidate) => candidate.id === switchNodeId);
    const switchPorts = node?.data.ports ?? [];
    return switchPorts.length > 0
      ? makeBridgeId(node?.data.stpConfig?.priority ?? DEFAULT_BRIDGE_PRIORITY, switchPorts)
      : null;
  };
  return ports
    .filter((port) => port.role === 'BLOCKED')
    .flatMap((port) => {
      const edge = topology.edges.find(
        (candidate) =>
          (candidate.source === port.switchNodeId && candidate.sourceHandle === port.portId) ||
          (candidate.target === port.switchNodeId && candidate.targetHandle === port.portId),
      );
      if (!edge) return [];
      const [farId, farPort] =
        edge.source === port.switchNodeId
          ? [edge.target, edge.targetHandle]
          : [edge.source, edge.sourceHandle];
      const far = ports.find((p) => p.switchNodeId === farId && p.portId === farPort);
      const blockedBridge = bridgeIdOf(port.switchNodeId);
      const winnerBridge = bridgeIdOf(farId);
      if (!far || !blockedBridge || !winnerBridge) return [];
      const [first, second] = [labelOf(topology, edge.source), labelOf(topology, edge.target)];
      return [
        {
          link: `${first} – ${second}`,
          port: portNames(topology, port.switchNodeId, port.portId),
          blocked: { label: labelOf(topology, port.switchNodeId), cost: port.rootPathCost },
          winner: {
            label: labelOf(topology, farId),
            cost: far.rootPathCost,
            id: formatBridgeId(winnerBridge),
          },
          tie: far.rootPathCost === port.rootPathCost,
          lowerId: compareBridgeId(winnerBridge, blockedBridge) < 0,
        },
      ];
    });
}

/**
 * A ping from one host to another, delivered with every link up, whose path
 * passes (or avoids) one switch: the path the spanning tree left open.
 */
export function treePathFacts(
  observation: StpObservation,
  from: string,
  to: string,
  through: { readonly label: string; readonly passes: boolean },
) {
  const { trace, topology } = observation;
  if (trace?.status !== 'delivered' || trace.srcNodeId !== from || trace.dstNodeId !== to) {
    return null;
  }
  if (anyLinkDown(topology)) return null;
  const path = packetPath(trace, topology);
  if (path.includes(through.label) !== through.passes) return null;
  const root = rootBridgeOf(topology);
  return root ? { path, root, blocked: blockedPortReasons(topology) } : null;
}

export type TreeFacts = NonNullable<ReturnType<typeof treePathFacts>>;

/** Why each blocked port is the end of its link that blocks, from the engine's costs and bridge IDs. */
function blockedWhy(blocked: TreeFacts['blocked']) {
  return {
    en: blocked
      .map(({ link, port, winner, blocked: loser, tie }) =>
        tie
          ? `On the ${link} link both ends are ${winner.cost} from the root, so the lower bridge ID, ${winner.label} (${winner.id}), wins it: its end is the designated port and forwards, so ${port.en} is blocked.`
          : `On the ${link} link ${winner.label} is nearer the root (${winner.cost}, against ${loser.cost} at ${loser.label}): its end is the designated port and forwards, so ${port.en} is blocked.`,
      )
      .join(' '),
    ja: blocked
      .map(({ link, port, winner, blocked: loser, tie }) =>
        tie
          ? `${link} のリンクでは、両端ともルートまでのコストが同じ ${winner.cost} なので、ブリッジ ID の小さい ${winner.label}（${winner.id}）側が指定ポートになり、${port.ja}が遮断されます。`
          : `${link} のリンクでは、${winner.label} のほうがルートに近い（コスト ${winner.cost}、${loser.label} は ${loser.cost}）ので、${winner.label} 側が指定ポートになり、${port.ja}が遮断されます。`,
      )
      .join(''),
  };
}

/** The why of a path the spanning tree chose: the root, the blocked port and why, the path, all from the engine. */
export function treeWhy({ path, root, blocked }: TreeFacts) {
  const ends = blockedWhy(blocked);
  return {
    en: `The root bridge is ${root.label} (${root.id}). Each switch keeps its best way to the root and spanning tree blocks the rest. ${ends.en} So the ping went ${path.join(' → ')}.`,
    ja: `ルートブリッジは ${root.label}（${root.id}）です。各スイッチはルートへのいちばん良い道を残し、それ以外をスパニングツリーが遮断します。${ends.ja}そのため ping は ${path.join(' → ')} と進みました。`,
  };
}

export function stpChallenges(observation: StpObservation): Challenge[] {
  return [
    simChallenge({
      id: 'direct-bc',
      goal: {
        en: 'With every link up, make B → C go straight over the B–C link, not through Switch A.',
        ja: 'どのリンクも止めずに、B → C が Switch A を通らず、B–C のリンクをまっすぐ通るようにしてください。',
      },
      hint: {
        en: 'Spanning tree keeps the links on each switch’s best way to the root bridge. Which switch must be root for B–C to be one of them?',
        ja: 'スパニングツリーが残すのは、各スイッチからルートブリッジへのいちばん良い道です。B–C がその道に入るには、どのスイッチがルートであればよいでしょうか？',
      },
      placeholder: {
        en: 'Spanning tree blocks the link that is on no switch’s best way to the root bridge; another root leaves another link blocked.',
        ja: 'スパニングツリーは、どのスイッチにとってもルートへのいちばん良い道ではないリンクを遮断します。ルートが変われば、遮断されるリンクも変わります。',
      },
      facts: treePathFacts(observation, 'host-b', 'host-c', { label: 'Switch A', passes: false }),
      why: treeWhy,
    }),
    simChallenge({
      id: 'ab-via-c',
      goal: {
        en: 'With every link up, make A → B take the long way, through Switch C.',
        ja: 'どのリンクも止めずに、A → B が Switch C を通る遠回りになるようにしてください。',
      },
      hint: {
        en: 'For A → B to go round, the A–B link must be the blocked one. Which root makes A–B nobody’s best way to it?',
        ja: 'A → B が遠回りするには、A–B のリンクが遮断される必要があります。どのスイッチがルートなら、A–B はだれにとってもルートへのいちばん良い道でなくなるでしょうか？',
      },
      placeholder: {
        en: 'Which link is blocked depends on which switch is root; the ping follows the links left open.',
        ja: 'どのリンクが遮断されるかは、どのスイッチがルートかで決まります。ping は残ったリンクを通ります。',
      },
      facts: treePathFacts(observation, 'host-a', 'host-b', { label: 'Switch C', passes: true }),
      why: treeWhy,
    }),
  ];
}
