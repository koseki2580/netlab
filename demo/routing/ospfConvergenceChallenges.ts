/**
 * Challenges for the OSPF convergence lesson (REQ-449): each is reached by
 * what the simulation engine did with the learner's last probe — the path it
 * took and the route R1 matched on the way — not by a model of the controls.
 *
 * Failing the link or changing R1's cost toward R2 rebuilds the lesson's
 * network, and the engine with it, so the trace on screen was always computed
 * under the link state and costs the page shows now.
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

const R1_R2_NETWORK = '10.0.12.0/30';

/** The OSPF costs the learner can give R1's interface toward R2 (the lesson's own is 1). */
export const R1_COSTS_TOWARD_R2 = [1, 2, 3, 4, 5, 10] as const;

/** R1's OSPF cost on its link to R2, as the topology configures it. */
export function r1CostTowardR2(topology: NetworkTopology): number {
  const r1 = topology.nodes.find((node) => node.id === 'r1');
  return (
    r1?.data.ospfConfig?.areas.find((area) => area.networks.includes(R1_R2_NETWORK))?.cost ?? 1
  );
}

/** The lesson's network with R1's OSPF cost toward R2 set to `cost`. */
export function withR1CostTowardR2(topology: NetworkTopology, cost: number): NetworkTopology {
  return {
    ...topology,
    nodes: topology.nodes.map((node) => {
      const config = node.data.ospfConfig;
      if (node.id !== 'r1' || !config) return node;
      return {
        ...node,
        data: {
          ...node.data,
          ospfConfig: {
            ...config,
            areas: config.areas.map((area) =>
              area.networks.includes(R1_R2_NETWORK) ? { ...area, cost } : area,
            ),
          },
        },
      };
    }),
  };
}

/** What the engine did with the last probe, under the link state and costs it was computed with. */
export interface OspfConvergenceObservation {
  readonly trace: PacketTrace | null;
  readonly linkDown: boolean;
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function ospfConvergenceObservation(
  state: SimulationState,
  topology: NetworkTopology,
  linkDown: boolean,
): OspfConvergenceObservation {
  return { trace: currentTrace(state), linkDown, topology };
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
  /** The router the probe went to from R1. */
  readonly nextRouter: string;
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
    nextRouter: labels[labels.indexOf(first.nodeLabel) + 1] ?? '',
  };
}

/** R1's OSPF route to a network in `topology`, as the routing engine computes it. */
function r1Route(topology: NetworkTopology, destination: string): RouteEntry | undefined {
  return protocolRegistry
    .resolveRouteTable(topology)
    .get('r1')
    ?.find((route) => route.destination === destination && route.protocol === 'ospf');
}

/** R1's route while every link is up, at the cost toward R2 the learner set. */
function routeWithAllLinksUp(topology: NetworkTopology, destination: string) {
  return r1Route(
    withR1CostTowardR2(buildOspfConvergenceTopology(false), r1CostTowardR2(topology)),
    destination,
  );
}

/** R1's route with the R1–R3 link taken away: what the path through R2 adds up to. */
function routeViaR2Only(topology: NetworkTopology, destination: string) {
  return r1Route(
    {
      ...topology,
      edges: topology.edges.map((edge) =>
        edge.id === 'e-r1-r3' ? { ...edge, data: { ...edge.data, state: 'down' as const } } : edge,
      ),
    },
    destination,
  );
}

/** The failed link, by its two routers' names: `R2–R4`. */
function primaryLinkName(topology: NetworkTopology): string {
  const edge = topology.edges.find((candidate) => candidate.id === PRIMARY_LINK_ID);
  return edge ? `${labelOf(topology, edge.source)}–${labelOf(topology, edge.target)}` : '';
}

export function ospfConvergenceChallenges(observation: OspfConvergenceObservation): Challenge[] {
  const { trace, linkDown, topology } = observation;
  const probe = deliveredProbe(trace, topology);
  const usedFailedLink = trace?.hops.some((hop) => hop.activeEdgeId === PRIMARY_LINK_ID) ?? false;
  const link = primaryLinkName(topology);
  const viaR3 = probe && !linkDown && probe.path.split(' → ').includes('R3') ? probe : null;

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
        const before = routeWithAllLinksUp(topology, sent.destination);
        const was = before
          ? {
              en: `, instead of ${before.nextHop} at metric ${before.metric} while the link was up`,
              ja: `（リンクがあったときは ${before.nextHop}、メトリック ${before.metric}）`,
            }
          : { en: '', ja: '' };
        return {
          en: `With the ${link} link down, R1 recomputed its shortest paths: its route to ${sent.destination} now goes to ${sent.nextHop} out of ${sent.egress} at metric ${sent.metric}${was.en}. The probe took ${sent.path}. Nobody typed in a new route: SPF found the cheapest path still alive.`,
          ja: `${link} のリンクが落ちたので、R1 は最短経路を計算し直しました。${sent.destination} への経路は、いまは ${sent.nextRouter} 側のインタフェース（${sent.egress}）から ${sent.nextHop} へ、メトリック ${sent.metric} です${was.ja}。プローブは ${sent.path} と進みました。誰も新しい経路を書き込んでいません。生きている中でいちばん安い経路を SPF が見つけたのです。`,
        };
      },
    }),
    simChallenge({
      id: 'via-r3-links-up',
      goal: {
        en: 'With every link up, make R1 send the probe through R3 — R3 as its only next hop, not one of two.',
        ja: 'すべてのリンクがつながったままで、R1 がプローブを R3 経由で送るようにしてください。次ホップが 2 つのうちの 1 つではなく、R3 だけになるようにします。',
      },
      hint: {
        en: 'SPF adds up the costs along each path. What must R1’s cost toward R2 be for the path through R2 to cost more than the one through R3?',
        ja: 'SPF は経路ごとにコストを足し合わせます。R2 経由の合計が R3 経由より高くなるには、R1 の R2 向けのコストがいくつ必要でしょうか？',
      },
      placeholder: {
        en: 'OSPF picks the path with the lowest total cost; when two totals are equal, it keeps both and shares the traffic.',
        ja: 'OSPF は合計コストがいちばん低い経路を選びます。合計が等しいときは両方を残し、通信を分け合います。',
      },
      facts: viaR3,
      why: (sent) => {
        const cost = r1CostTowardR2(topology);
        const viaR2 = routeViaR2Only(topology, sent.destination);
        const r2Total = viaR2?.metric;
        return {
          en: `With R1’s cost toward R2 at ${cost}, the path through R2 adds up to ${r2Total ?? '?'}, more than ${sent.metric} through R3, so SPF gave R1 one route to ${sent.destination}: ${sent.nextHop} out of ${sent.egress} at metric ${sent.metric}. The probe took ${sent.path} with every link up. OSPF follows the lowest total cost, not which link is “primary”; at equal totals R1 would have kept both next hops and hashed each flow to one of them (ECMP).`,
          ja: `R1 の R2 向けのコストが ${cost} なので、R2 経由の合計は ${r2Total ?? '?'} になり、R3 経由の ${sent.metric} より高くなりました。だから SPF は R1 に ${sent.destination} への経路を 1 本だけ入れました。${sent.nextRouter} 側のインタフェース（${sent.egress}）から ${sent.nextHop} へ、メトリック ${sent.metric} です。プローブは、すべてのリンクがつながったまま ${sent.path} と進みました。OSPF が従うのはどのリンクが「主経路」かではなく、合計コストの低さです。合計が等しければ、R1 は次ホップを 2 つとも残し、フローごとにハッシュでどちらかへ振り分けます（ECMP）。`,
        };
      },
    }),
  ];
}
