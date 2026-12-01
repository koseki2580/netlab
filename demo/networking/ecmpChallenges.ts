/**
 * Challenges for the ECMP lesson (REQ-449): goals reached with the lesson's
 * send button, each checked against what the simulation engine did with the
 * flows it sent — the hash, bucket and next hop Leaf A recorded per flow —
 * not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { InFlightPacket } from '../../src/types/packets';
import type { EcmpTrace, PacketHop, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { labelOf, simChallenge } from './simChallengeKit';

/** Flows sent per press of the button, one per source port. */
export const FLOWS_PER_BURST = 8;
const FIRST_SOURCE_PORT = 49152;

/**
 * The lesson's send button, called by the page and by the tests alike: eight
 * UDP flows from the Client to the Server that differ only in source port,
 * sent by `sendPacket` (the page's) without clearing, so each press adds a run.
 */
export function ecmpLessonActions(sendPacket: (packet: InFlightPacket) => Promise<void>) {
  return {
    sendFlows: async () => {
      for (let index = 0; index < FLOWS_PER_BURST; index += 1) {
        await sendPacket(
          buildUdpPacket({
            srcNodeId: 'client-1',
            dstNodeId: 'server-1',
            srcIp: '10.0.0.10',
            dstIp: '10.0.4.10',
            srcPort: FIRST_SOURCE_PORT + index,
            dstPort: 443,
            srcMac: '02:00:00:00:00:10',
            dstMac: '02:00:00:00:00:20',
            timestamp: 1_000 + index,
            packetId: `ecmp-${index + 1}`,
            payload: { layer: 'raw', data: `flow-${index + 1}` },
          }),
        );
      }
    },
  };
}

/** One flow's ECMP decision, as the engine recorded it. */
interface Decision {
  readonly hop: PacketHop & { readonly ecmpTrace: EcmpTrace };
  readonly delivered: boolean;
}

/** What the engine did: every ECMP decision on the flows sent so far, and the devices' names. */
export interface EcmpObservation {
  readonly decisions: readonly Decision[];
  readonly topology: NetworkTopology;
}

/** The engine's state as the lesson reads it. */
export function ecmpObservation(
  state: SimulationState,
  topology: NetworkTopology,
): EcmpObservation {
  const decisions = state.traces.flatMap((trace) =>
    trace.hops
      .filter((hop): hop is Decision['hop'] => hop.ecmpTrace !== undefined)
      .map((hop) => ({ hop, delivered: trace.status === 'delivered' })),
  );
  return { decisions, topology };
}

/** The flow's five values: what the hash reads. */
const fiveTuple = (hop: PacketHop) =>
  `${hop.srcIp}:${hop.srcPort ?? ''} → ${hop.dstIp}:${hop.dstPort ?? ''} ${hop.protocol}`;

/** The device that owns a next-hop address. */
function deviceAt(topology: NetworkTopology, ip: string): string {
  const owner = topology.nodes.find(
    (node) =>
      node.data.ip === ip ||
      (node.data.interfaces ?? []).some((candidate) => candidate.ipAddress === ip),
  );
  return owner ? labelOf(topology, owner.id) : ip;
}

/** The facts of a flow sent twice that the engine sent the same way both times. */
interface RepeatedFlow {
  readonly tuple: string;
  readonly times: number;
  readonly router: string;
  readonly hash: number;
  readonly bucket: number;
  readonly candidates: number;
  readonly nextHop: string;
  readonly via: string;
  /** Other flows, differing in their five values, that the same router sent another way. */
  readonly otherWay: readonly { readonly tuple: string; readonly via: string }[];
}

function repeatedFlow(o: EcmpObservation): RepeatedFlow | null {
  const byTuple = new Map<string, Decision[]>();
  for (const decision of o.decisions) {
    const key = `${decision.hop.ecmpTrace.routerId} ${fiveTuple(decision.hop)}`;
    byTuple.set(key, [...(byTuple.get(key) ?? []), decision]);
  }
  for (const sent of byTuple.values()) {
    const [first] = sent;
    if (!first || sent.length < 2 || !sent.every((d) => d.delivered)) continue;
    const { ecmpTrace } = first.hop;
    const same = sent.every(
      (d) =>
        d.hop.ecmpTrace.flowHash === ecmpTrace.flowHash &&
        d.hop.ecmpTrace.chosen.nextHop === ecmpTrace.chosen.nextHop,
    );
    if (!same) continue;
    const tuple = fiveTuple(first.hop);
    const otherWay = [
      ...new Map(
        o.decisions
          .filter(
            (d) =>
              d.hop.ecmpTrace.routerId === ecmpTrace.routerId &&
              d.hop.ecmpTrace.chosen.nextHop !== ecmpTrace.chosen.nextHop,
          )
          .map((d) => [
            fiveTuple(d.hop),
            {
              tuple: fiveTuple(d.hop),
              via: deviceAt(o.topology, d.hop.ecmpTrace.chosen.nextHop),
            },
          ]),
      ).values(),
    ];
    return {
      tuple,
      times: sent.length,
      router: labelOf(o.topology, ecmpTrace.routerId),
      hash: ecmpTrace.flowHash,
      bucket: ecmpTrace.bucket + 1,
      candidates: ecmpTrace.candidateCount,
      nextHop: ecmpTrace.chosen.nextHop,
      via: deviceAt(o.topology, ecmpTrace.chosen.nextHop),
      otherWay,
    };
  }
  return null;
}

export function ecmpChallenges(observation: EcmpObservation): Challenge[] {
  return [
    simChallenge({
      id: 'same-flow-same-path',
      goal: {
        en: 'Send one flow a second time and make Leaf A pick the same spine for it again.',
        ja: '同じフローをもう一度送り、Leaf A がそのフローにまた同じ Spine を選ぶようにしてください。',
      },
      hint: {
        en: 'Leaf A does not take turns: it computes a number from each flow’s addresses and ports. What happens to that number when the same flow comes again?',
        ja: 'Leaf A は順番に振り分けているのではなく、フローのアドレスとポートから数を計算しています。同じフローがもう一度来たら、その数はどうなるでしょうか？',
      },
      placeholder: {
        en: 'The hash reads only the flow’s addresses, ports and protocol, so the same flow gets the same number, the same bucket and the same next hop every time.',
        ja: 'ハッシュが読むのはフローのアドレス・ポート・プロトコルだけです。だから同じフローは毎回同じ数になり、同じバケット、同じ次ホップを通ります。',
      },
      facts: repeatedFlow(observation),
      why: (f) => {
        const others = f.otherWay.length;
        return {
          en: `The flow ${f.tuple} was sent ${f.times} times. Each time ${f.router} computed the same hash, ${f.hash}, so it fell into bucket ${f.bucket} of ${f.candidates} and went to next hop ${f.nextHop} (${f.via}).${others > 0 ? ` ${others} other flow${others === 1 ? '' : 's'}, differing only in a port, hashed to another bucket and went via ${f.otherWay[0]!.via}.` : ''} Because a flow never changes paths, its packets cannot overtake each other.`,
          ja: `フロー ${f.tuple} は ${f.times} 回送られました。${f.router} は毎回同じハッシュ値 ${f.hash} を計算したので、${f.candidates} 個のうちバケット ${f.bucket} に入り、次ホップ ${f.nextHop}（${f.via}）へ送られました。${others > 0 ? `ポートだけが違うほかの ${others} 個のフローは、別のバケットに入って ${f.otherWay[0]!.via} を通りました。` : ''}フローが経路を変えないので、そのパケットどうしが追い越し合うことはありません。`,
        };
      },
    }),
  ];
}
