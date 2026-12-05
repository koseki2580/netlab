/**
 * Challenges for the ECMP lesson (REQ-449): goals reached with the lesson's
 * send buttons (eight flows, or one flow from a chosen source port), each checked against what the simulation engine did with the
 * flows it sent — the hash, bucket and next hop Leaf A recorded per flow —
 * not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { InFlightPacket } from '../../src/types/packets';
import type {
  EcmpTrace,
  PacketHop,
  PacketTrace,
  SimulationState,
} from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

/** Flows sent per press of the button, one per source port. */
export const FLOWS_PER_BURST = 8;
const FIRST_SOURCE_PORT = 49152;
/** The source ports the one-flow sender offers: the burst's eight and eight more. */
export const SINGLE_FLOW_PORTS = Array.from(
  { length: 16 },
  (_, index) => FIRST_SOURCE_PORT + index,
);
/** The packet ids of one-flow sends start with this; the burst's are `ecmp-<n>`. */
const SINGLE_PREFIX = 'ecmp-single-';
/** Whether a trace is a one-flow send rather than one of the burst's eight. */
export const isSingleFlowTrace = (trace: PacketTrace) => trace.packetId.startsWith(SINGLE_PREFIX);

let singleSequence = 0;

const flowPacket = (srcPort: number, packetId: string, timestamp: number, data: string) =>
  buildUdpPacket({
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    srcIp: '10.0.0.10',
    dstIp: '10.0.4.10',
    srcPort,
    dstPort: 443,
    srcMac: '02:00:00:00:00:10',
    dstMac: '02:00:00:00:00:20',
    timestamp,
    packetId,
    payload: { layer: 'raw', data },
  });

/**
 * The lesson's send buttons, called by the page and by the tests alike: eight
 * UDP flows from the Client to the Server that differ only in source port, or
 * one flow from the source port the learner picks. Both use `sendPacket` (the
 * page's) without clearing, so each press adds to what was sent.
 */
export function ecmpLessonActions(sendPacket: (packet: InFlightPacket) => Promise<void>) {
  return {
    sendFlows: async () => {
      for (let index = 0; index < FLOWS_PER_BURST; index += 1) {
        await sendPacket(
          flowPacket(
            FIRST_SOURCE_PORT + index,
            `ecmp-${index + 1}`,
            1_000 + index,
            `flow-${index + 1}`,
          ),
        );
      }
    },
    sendFlow: async (srcPort: number) => {
      singleSequence += 1;
      await sendPacket(
        flowPacket(srcPort, `${SINGLE_PREFIX}${singleSequence}`, 2_000 + singleSequence, 'flow'),
      );
    },
  };
}

/** One flow's ECMP decision, as the engine recorded it. */
interface Decision {
  readonly hop: PacketHop & { readonly ecmpTrace: EcmpTrace };
  readonly delivered: boolean;
  readonly single: boolean;
}

/** What the engine did: every ECMP decision so far, the one-flow sends, and the devices' names. */
export interface EcmpObservation {
  readonly decisions: readonly Decision[];
  /** The one-flow sends, oldest first; the last is the trace on screen, or none counts. */
  readonly singles: readonly Decision[];
  readonly topology: NetworkTopology;
}

const decisionOf = (trace: PacketTrace): Decision | null => {
  const hop = trace.hops.find((candidate): candidate is Decision['hop'] => !!candidate.ecmpTrace);
  return hop
    ? {
        hop,
        delivered: trace.status === 'delivered',
        single: trace.packetId.startsWith(SINGLE_PREFIX),
      }
    : null;
};

/**
 * The engine's state as the lesson reads it. The one-flow sends count only
 * while the last of them is the trace on screen: the learner's last action.
 */
export function ecmpObservation(
  state: SimulationState,
  topology: NetworkTopology,
): EcmpObservation {
  const decisions = state.traces.flatMap((trace) => {
    const decision = decisionOf(trace);
    return decision ? [decision] : [];
  });
  const current = currentTrace(state);
  const onScreen = current?.packetId.startsWith(SINGLE_PREFIX) ?? false;
  return { decisions, singles: onScreen ? decisions.filter((d) => d.single) : [], topology };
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

const factsOf = (o: EcmpObservation, d: Decision) => ({
  tuple: fiveTuple(d.hop),
  port: d.hop.srcPort ?? 0,
  router: labelOf(o.topology, d.hop.ecmpTrace.routerId),
  hash: d.hop.ecmpTrace.flowHash,
  bucket: d.hop.ecmpTrace.bucket + 1,
  candidates: d.hop.ecmpTrace.candidateCount,
  nextHop: d.hop.ecmpTrace.chosen.nextHop,
  via: deviceAt(o.topology, d.hop.ecmpTrace.chosen.nextHop),
});

/** The last two one-flow sends, from different ports, sent to different spines. */
function splitPair(o: EcmpObservation) {
  const [before, last] = o.singles.slice(-2);
  if (!before || !last || !before.delivered || !last.delivered) return null;
  if (before.hop.srcPort === last.hop.srcPort) return null;
  if (before.hop.ecmpTrace.chosen.nextHop === last.hop.ecmpTrace.chosen.nextHop) return null;
  return { before: factsOf(o, before), last: factsOf(o, last) };
}

/** The last one-flow send, via Spine 2, of a flow a burst had already sent the same way. */
function repeatedOnSpine2(o: EcmpObservation) {
  const last = o.singles[o.singles.length - 1];
  if (!last || !last.delivered) return null;
  const facts = factsOf(o, last);
  if (facts.via !== 'Spine 2') return null;
  const earlier = o.decisions.filter(
    (d) => !d.single && d.delivered && fiveTuple(d.hop) === facts.tuple,
  );
  const first = earlier[0];
  if (!first || !earlier.every((d) => d.hop.ecmpTrace.chosen.nextHop === facts.nextHop))
    return null;
  return { ...facts, times: earlier.length };
}

export function ecmpChallenges(observation: EcmpObservation): Challenge[] {
  return [
    simChallenge({
      id: 'split-two-flows',
      goal: {
        en: 'Send two single flows one after the other that differ only in source port, and make Leaf A put them on different spines.',
        ja: '送信元ポートだけが違う 1 本ずつのフローを続けて 2 回送り、Leaf A が 2 本を別々の Spine へ送るようにしてください。',
      },
      hint: {
        en: 'Leaf A does not take turns: it computes a number from each flow’s addresses and ports. Which ports went which way in the eight flows?',
        ja: 'Leaf A は順番に振り分けているのではなく、フローのアドレスとポートから数を計算しています。8 本のフローでは、どのポートがどちらへ行ったでしょうか？',
      },
      placeholder: {
        en: 'Change one value the hash reads and the number changes, and so may the bucket.',
        ja: 'ハッシュが読む値を 1 つ変えると数が変わり、バケットも変わることがあります。',
      },
      facts: splitPair(observation),
      why: ({ before, last }) => ({
        en: `${before.tuple} hashed to ${before.hash}, bucket ${before.bucket} of ${before.candidates}, via ${before.nextHop} (${before.via}); ${last.tuple} hashed to ${last.hash}, bucket ${last.bucket}, via ${last.nextHop} (${last.via}). Only the source port differed, ${before.port} and ${last.port}, yet ${last.router} computed two unrelated numbers. That is how ECMP spreads many flows over the paths without splitting any one of them.`,
        ja: `${before.tuple} はハッシュ値 ${before.hash} で ${before.candidates} 個のうちバケット ${before.bucket} に入り、${before.nextHop}（${before.via}）へ送られました。${last.tuple} はハッシュ値 ${last.hash} でバケット ${last.bucket} に入り、${last.nextHop}（${last.via}）へ送られました。違うのは送信元ポート ${before.port} と ${last.port} だけですが、${last.router} はまったく別の数を計算しました。ECMP はこうして、1 本のフローを分けずに、多くのフローを経路に散らします。`,
      }),
    }),
    simChallenge({
      id: 'same-flow-same-path',
      goal: {
        en: 'Send by itself one of the eight flows, picked so that Leaf A sends it via Spine 2.',
        ja: '8 本のフローのうち 1 本を選んで単独で送り、Leaf A がそれを Spine 2 へ送るようにしてください。',
      },
      hint: {
        en: 'The hash reads only the flow’s addresses, ports and protocol. What did Leaf A do with that same flow in the burst?',
        ja: 'ハッシュが読むのは、フローのアドレス・ポート・プロトコルだけです。同じフローを、Leaf A は 8 本まとめて送ったときにどう扱ったでしょうか？',
      },
      placeholder: {
        en: 'The same flow gets the same number, the same bucket and the same next hop every time.',
        ja: '同じフローは、毎回同じ数、同じバケット、同じ次ホップになります。',
      },
      facts: repeatedOnSpine2(observation),
      why: (f) => ({
        en: `The flow ${f.tuple} had been sent ${f.times} time${f.times === 1 ? '' : 's'} in the burst, and sent alone it got the same hash, ${f.hash}, so it fell into bucket ${f.bucket} of ${f.candidates} again and went to next hop ${f.nextHop} (${f.via}). Because a flow never changes paths, its packets cannot overtake each other.`,
        ja: `フロー ${f.tuple} は 8 本まとめての送信で ${f.times} 回送られていて、単独で送っても同じハッシュ値 ${f.hash} になりました。だから ${f.candidates} 個のうちバケット ${f.bucket} に再び入り、次ホップ ${f.nextHop}（${f.via}）へ送られました。フローが経路を変えないので、そのパケットどうしが追い越し合うことはありません。`,
      }),
    }),
  ];
}
