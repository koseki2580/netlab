/**
 * Challenges for the OSPF convergence lesson (REQ-449): each is reached by
 * what the simulation engine did with the learner's last probe — the path it
 * took and the route R1 matched on the way — not by a model of the controls.
 *
 * Failing the link rebuilds the lesson's network, and the engine with it, so
 * an earlier probe is known only from the page's record of finished runs.
 */
import type { Challenge } from '../components/LessonChallenges';
import { protocolRegistry } from '../../src/registry/ProtocolRegistry';
import { buildOspfConvergenceTopology } from '../../src/scenarios/ospf-convergence';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { RouteEntry } from '../../src/types/routing';
import {
  isNeighborLookupHop,
  type PacketHop,
  type PacketTrace,
  type SimulationState,
} from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  currentTrace,
  labelOf,
  packetEndsWith,
  routerHops,
  simChallenge,
} from '../networking/simChallengeKit';

/** The inter-router link this lesson fails; the assessment names the same id. */
export const PRIMARY_LINK_ID = 'e-r2-r4';

/** The probe the lesson sends: C1 → C2. */
const PROBE_FROM = 'c1';
const PROBE_TO = '10.4.0.10';

/** The lesson's send button, called by the page and by the tests alike. */
export function ospfConvergenceLessonActions(
  engine: Pick<SimulationEngine, 'clearTraces' | 'ping'>,
) {
  return {
    /** "Send Probe": the previous probe's trace goes, the learned tables stay. */
    sendProbe: async () => {
      engine.clearTraces();
      await engine.ping(PROBE_FROM, PROBE_TO);
    },
  };
}

/** One finished probe, as the page records it across the link's failures. */
export interface OspfProbeRun {
  readonly packetId: string;
  readonly linkDown: boolean;
  readonly path: string;
}

/** What the engine did with the last probe, under the link's state, and the run before it. */
export interface OspfConvergenceObservation {
  readonly trace: PacketTrace | null;
  readonly linkDown: boolean;
  /** The probe the learner sent before the one on screen, if any. */
  readonly earlier: OspfProbeRun | null;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function ospfConvergenceObservation(
  state: SimulationState,
  topology: NetworkTopology,
  linkDown: boolean,
  runs: readonly OspfProbeRun[],
): OspfConvergenceObservation {
  const trace = currentTrace(state);
  const earlier = [...runs].reverse().find((run) => run.packetId !== trace?.packetId) ?? null;
  return { trace, linkDown, earlier, topology };
}

/** The probe's way to C2: its hops up to the delivery, without the ARP beside them. */
function requestLeg(trace: PacketTrace): PacketHop[] {
  const end = trace.hops.findIndex((hop) => hop.event === 'deliver' || hop.event === 'drop');
  return trace.hops.slice(0, end + 1 || undefined).filter((hop) => !isNeighborLookupHop(hop));
}

/** What R1 did with a delivered probe: the path, and the route it matched. */
interface ProbeFacts {
  readonly path: string;
  readonly destination: string;
  readonly nextHop: string;
  readonly metric: number;
  readonly egress: string;
}

function deliveredProbe(trace: PacketTrace | null, topology: NetworkTopology): ProbeFacts | null {
  if (!trace || trace.status !== 'delivered' || !packetEndsWith(trace, 'deliver')) return null;
  const leg = requestLeg(trace);
  const first = routerHops({ ...trace, hops: leg }, topology)[0];
  const winner = first?.routingDecision?.winner;
  if (!first || !winner || !first.egressInterfaceName) return null;
  const labels = leg.map((hop) => hop.nodeLabel).filter((label, at, all) => label !== all[at - 1]);
  return {
    path: labels.join(' → '),
    destination: winner.destination,
    nextHop: winner.nextHop,
    metric: winner.metric,
    egress: first.egressInterfaceName,
  };
}

/** R1's OSPF route to a network while every link is up, as the routing engine computes it. */
function routeWithAllLinksUp(destination: string): RouteEntry | undefined {
  return protocolRegistry
    .resolveRouteTable(buildOspfConvergenceTopology(false))
    .get('r1')
    ?.find((route) => route.destination === destination && route.protocol === 'ospf');
}

/** The failed link, by its two routers' names: `R2–R4`. */
function primaryLinkName(topology: NetworkTopology): string {
  const edge = topology.edges.find((candidate) => candidate.id === PRIMARY_LINK_ID);
  return edge ? `${labelOf(topology, edge.source)}–${labelOf(topology, edge.target)}` : '';
}

export function ospfConvergenceChallenges(observation: OspfConvergenceObservation): Challenge[] {
  const { trace, linkDown, earlier, topology } = observation;
  const probe = deliveredProbe(trace, topology);
  const usedFailedLink = trace?.hops.some((hop) => hop.activeEdgeId === PRIMARY_LINK_ID) ?? false;
  const link = primaryLinkName(topology);

  return [
    simChallenge({
      id: 'backup-path',
      goal: {
        en: `Get the probe to C2 while the ${link} link is down.`,
        ja: `${link} のリンクが落ちたままで、プローブを C2 に届けてください。`,
      },
      hint: {
        en: 'When a link fails, OSPF floods the change and every router runs SPF again. What is the cheapest path left from R1 to C2?',
        ja: 'リンクが落ちると、OSPF はその変化を広め、どのルータも SPF を計算し直します。R1 から C2 へ残っているいちばん安い経路はどれでしょうか？',
      },
      placeholder: {
        en: 'After a failure, each router recomputes its shortest paths and forwards on the cheapest path still alive.',
        ja: '障害のあと、各ルータは最短経路を計算し直し、生きている中でいちばん安い経路で転送します。',
      },
      facts: linkDown && probe && !usedFailedLink ? probe : null,
      why: (sent) => {
        const before = routeWithAllLinksUp(sent.destination);
        const was = before
          ? {
              en: `, instead of ${before.nextHop} at metric ${before.metric} while the link was up`,
              ja: `（リンクがあったときは ${before.nextHop}、メトリック ${before.metric}）`,
            }
          : { en: '', ja: '' };
        return {
          en: `With the ${link} link down, R1 recomputed its shortest paths: its route to ${sent.destination} now goes to ${sent.nextHop} out of ${sent.egress} at metric ${sent.metric}${was.en}. The probe took ${sent.path}. Nobody typed in a new route: SPF found the cheapest path still alive.`,
          ja: `${link} のリンクが落ちたので、R1 は最短経路を計算し直しました。${sent.destination} への経路は、いまは ${sent.egress} から ${sent.nextHop} へ、メトリック ${sent.metric} です${was.ja}。プローブは ${sent.path} と進みました。誰も新しい経路を書き込んでいません。生きている中でいちばん安い経路を SPF が見つけたのです。`,
        };
      },
    }),
    simChallenge({
      id: 'back-to-primary',
      goal: {
        en: 'After a probe has taken the backup path, make the next probe take the cheap path again.',
        ja: 'プローブが予備の経路を通ったあとで、次のプローブがまた安い経路を通るようにしてください。',
      },
      hint: {
        en: 'OSPF has no memory of which path it used last. What does SPF pick when every link is there?',
        ja: 'OSPF は前にどの経路を使ったかを覚えていません。すべてのリンクがそろっているとき、SPF はどれを選ぶでしょうか？',
      },
      placeholder: {
        en: 'OSPF always uses the lowest total cost it can see, so a restored link wins its traffic back at once.',
        ja: 'OSPF はいつも見えている中で合計コストがいちばん低い経路を使うので、戻ったリンクにはすぐに通信が戻ります。',
      },
      facts:
        !linkDown && probe && earlier?.linkDown && earlier.path !== probe.path
          ? { ...probe, earlierPath: earlier.path }
          : null,
      why: (sent) => ({
        en: `As soon as the ${link} link came back, R1’s SPF found the cheaper path again: ${sent.nextHop} out of ${sent.egress} at metric ${sent.metric}. The probe took ${sent.path}; with the link down it had taken ${sent.earlierPath}. OSPF does not stay on the backup path: it always uses the lowest total cost it can see.`,
        ja: `${link} のリンクが戻るとすぐに、R1 の SPF はまた安い経路を見つけました。${sent.egress} から ${sent.nextHop} へ、メトリック ${sent.metric} です。プローブは ${sent.path} と進みました。リンクが落ちていたときは ${sent.earlierPath} でした。OSPF は予備の経路に居座りません。いつも、見えている中で合計コストがいちばん低い経路を使います。`,
      }),
    }),
  ];
}
