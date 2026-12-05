/**
 * Challenges for the RSTP and MSTP lesson (REQ-449): goals reached by a ping
 * from Host A to Host C, each checked against what the simulation engine did —
 * the path its trace took and the spanning tree it forwarded by in the view
 * the learner chose (link cut, MST instance) — not against the lesson's model.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { packetPath, simChallenge } from './simChallengeKit';
import {
  portNames,
  stpLessonActions,
  stpObservation,
  treePathFacts,
  treeWhy,
  type StpObservation,
} from './stpChallenges';

/** The MST instance the page shows, if any: its tree is the one the engine forwards by. */
export interface MstInstanceShown {
  readonly id: number;
  readonly vlans: string;
}

export interface RstpObservation extends StpObservation {
  readonly instance: MstInstanceShown | null;
}

export function rstpObservation(
  state: SimulationState,
  topology: NetworkTopology,
  instance: MstInstanceShown | null,
): RstpObservation {
  return { ...stpObservation(state, topology), instance };
}

/** The lesson's ping button, called by the page and by the tests alike. */
export function rstpLessonActions(
  engine: Pick<SimulationEngine, 'clear' | 'reset'>,
  sendPacket: (packet: InFlightPacket) => Promise<unknown>,
  topology: NetworkTopology,
) {
  const { ping } = stpLessonActions(engine, sendPacket, topology);
  return { pingAC: () => ping('host-a', 'host-c') };
}

/**
 * A ping from Host A delivered to Host C while Switch C's port toward Switch A
 * is down, and the port Switch C now reaches the root by.
 */
function takeOverFacts(observation: RstpObservation) {
  const { trace, topology } = observation;
  if (
    trace?.status !== 'delivered' ||
    trace.srcNodeId !== 'host-a' ||
    trace.dstNodeId !== 'host-c'
  ) {
    return null;
  }
  const ports = [...(topology.stpStates?.values() ?? [])];
  const cut = ports.find(
    (port) => port.switchNodeId === 'switch-c' && port.portId === 'ca' && port.role === 'DISABLED',
  );
  const root = ports.find((port) => port.switchNodeId === 'switch-c' && port.role === 'ROOT');
  if (!cut || !root) return null;
  return {
    path: packetPath(trace, topology),
    cut: portNames(topology, cut.switchNodeId, cut.portId),
    root: portNames(topology, root.switchNodeId, root.portId),
  };
}

/** A → C through Switch B in an MST instance's tree, with every link up, and that instance. */
function detourFacts(observation: RstpObservation) {
  const { instance } = observation;
  const facts = treePathFacts(observation, 'host-a', 'host-c', { label: 'Switch B', passes: true });
  return facts && instance ? { ...facts, instance } : null;
}

export function rstpChallenges(observation: RstpObservation): Challenge[] {
  return [
    simChallenge({
      id: 'take-over',
      goal: {
        en: 'Get a ping from Host A to Host C delivered with the A–C link cut.',
        ja: 'A–C の回線が切れた状態で、Host A から Host C への ping を届けてください。',
      },
      hint: {
        en: 'Switch C already knows a second way to the root. Which port was it keeping ready?',
        ja: 'Switch C は、ルートへの 2 本目の道をもう知っています。どのポートを予備にしていたでしょうか？',
      },
      placeholder: {
        en: 'When the root port’s link fails, the alternate port becomes the root port and traffic takes the other way.',
        ja: 'ルートポートの回線が切れると、代替ポートがルートポートになり、通信はもう一方の道を通ります。',
      },
      facts: takeOverFacts(observation),
      why: ({ path, cut, root }) => ({
        en: `${cut.en} is down, so Switch C’s way to the root is now ${root.en} — the alternate port it kept ready — and the ping went ${path.join(' → ')}. RSTP moves an alternate port to forwarding at once; classic 802.1D waits 30 to 50 seconds.`,
        ja: `${cut.ja} が切れたので、Switch C のルートへの道は ${root.ja} になりました（予備にしていた代替ポートです）。ping は ${path.join(' → ')} と進みました。RSTP は代替ポートをすぐ転送に切り替えます。昔の 802.1D では 30〜50 秒待ちます。`,
      }),
    }),
    simChallenge({
      id: 'mst-detour',
      goal: {
        en: 'With every link up, make a ping from Host A to Host C pass through Switch B.',
        ja: 'どの回線も切らずに、Host A から Host C への ping が Switch B を通るようにしてください。',
      },
      hint: {
        en: 'Which link rests depends on which switch is root. Is there a tree whose root makes A–C rest?',
        ja: 'どの回線が休むかは、どのスイッチがルートかで決まります。A–C が休むようなルートのツリーはあるでしょうか？',
      },
      placeholder: {
        en: 'Each MST instance has its own root, so each rests a different link and its VLANs take a different path.',
        ja: 'MST のインスタンスごとにルートがちがうので、休む回線も、その VLAN の通る道もちがいます。',
      },
      facts: detourFacts(observation),
      why: ({ instance, ...facts }) => {
        const tree = treeWhy(facts);
        return {
          en: `The ping was in MST instance ${instance.id} (VLAN ${instance.vlans}), which has a tree of its own. ${tree.en}`,
          ja: `この ping は MST インスタンス ${instance.id}（VLAN ${instance.vlans}）のもので、このインスタンスには専用のツリーがあります。${tree.ja}`,
        };
      },
    }),
  ];
}
