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
  anyLinkDown,
  blockedPortsOf,
  currentTrace,
  packetPath,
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
  return root ? { path, root, blocked: blockedPortsOf(topology) } : null;
}

export type TreeFacts = NonNullable<ReturnType<typeof treePathFacts>>;

/** The why of a path the spanning tree chose: the root, the blocked port, the path, all from the engine. */
export function treeWhy({ path, root, blocked }: TreeFacts) {
  return {
    en: `The root bridge is ${root.label} (${root.id}). Each switch keeps its best way to the root and spanning tree blocks the rest — now ${blocked.join(', ')} — so the ping went ${path.join(' → ')}.`,
    ja: `ルートブリッジは ${root.label}（${root.id}）です。各スイッチはルートへのいちばん良い道を残し、それ以外をスパニングツリーが遮断します。いま遮断されているのは ${blocked.join('、')} なので、ping は ${path.join(' → ')} と進みました。`,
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
