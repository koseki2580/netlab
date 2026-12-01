/**
 * Challenges for the NAT lesson (REQ-449): goals reached by sending, each
 * checked against what the simulation engine did on the learner's last send —
 * its trace and the router's translation table — not against a model of the
 * controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import { peerSeenBy } from '../../src/layers/l4-transport/peerSeenBy';
import type { InFlightPacket } from '../../src/types/packets';
import type { NatTranslation, PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NatEntry } from '../../src/types/nat';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

/** Which machine at home has each private address. */
export const NAT_HOME_NODE: Readonly<Record<string, { id: string; label: string }>> = {
  '192.168.1.10': { id: 'client-1', label: 'Client A' },
  '192.168.1.20': { id: 'client-2', label: 'Client B' },
};

let packetSequence = 0;

function makePacket(
  prefix: string,
  srcNodeId: string,
  dstNodeId: string,
  srcIp: string,
  dstIp: string,
  srcPort: number,
  dstPort: number,
  /** The reply to a SYN is a SYN-ACK; everything else here opens a connection. */
  reply = false,
): InFlightPacket {
  packetSequence += 1;
  return {
    id: `${prefix}-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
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
          srcPort,
          dstPort,
          seq: 0,
          ack: 0,
          flags: { syn: true, ack: reply, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: reply ? '' : 'GET / HTTP/1.1' },
        },
      },
    },
  };
}

/** The send the Internet Host's reply answers, as the server saw it. */
export interface NatLastOut {
  readonly from: string;
  readonly seen: { readonly ip: string; readonly port: number };
  readonly serverIp: string;
  readonly serverPort: number;
}

/**
 * The reply answers the send made last, the way a server answers whoever just
 * spoke to it: to the address and port it saw, read from that send's trace by
 * the rule the engine's own TCP uses (RFC 3022 §2.2, REQ-381).
 */
export function natLastOut(state: SimulationState): NatLastOut | undefined {
  const lastSent = [...state.traces]
    .reverse()
    .find((trace) => trace.packetId.startsWith('nat-snat') && trace.status === 'delivered');
  const seen = lastSent ? peerSeenBy(lastSent, 'server-1') : null;
  const atServer = lastSent?.hops.find(
    (hop) => hop.nodeId === 'server-1' && hop.event === 'deliver',
  );
  return seen && atServer?.dstPort !== undefined
    ? {
        from: lastSent!.hops[0]!.srcIp,
        seen,
        serverIp: atServer.dstIp,
        serverPort: atServer.dstPort,
      }
    : undefined;
}

/** The lesson's four send buttons, called by the page and by the tests alike. */
export function natLessonActions(sendPacket: (packet: InFlightPacket) => Promise<unknown>) {
  return {
    sendFromA: () =>
      sendPacket(
        makePacket('nat-snat', 'client-1', 'server-1', '192.168.1.10', '198.51.100.10', 54321, 80),
      ),
    sendFromB: () =>
      sendPacket(
        makePacket(
          'nat-snat-b',
          'client-2',
          'server-1',
          '192.168.1.20',
          '198.51.100.10',
          54322,
          80,
        ),
      ),
    /** Addressed to what the server saw: the shared address and the port the router chose. */
    sendReply: async (lastOut: NatLastOut | undefined) => {
      const replyTo = lastOut ? NAT_HOME_NODE[lastOut.from] : undefined;
      if (!lastOut || !replyTo) return;
      await sendPacket(
        makePacket(
          'nat-reply',
          'server-1',
          replyTo.id,
          lastOut.serverIp,
          lastOut.seen.ip,
          lastOut.serverPort,
          lastOut.seen.port,
          true,
        ),
      );
    },
    sendInbound: () =>
      sendPacket(
        makePacket('nat-dnat', 'server-1', 'client-1', '198.51.100.10', '203.0.113.1', 55000, 8080),
      ),
  };
}

/** What the engine did: the trace on screen, the router's translations, the devices' names. */
export interface NatObservation {
  readonly trace: PacketTrace | null;
  readonly entries: readonly NatEntry[];
  readonly labelOf: (nodeId: string) => string;
}

export function natObservation(state: SimulationState, topology: NetworkTopology): NatObservation {
  return {
    trace: currentTrace(state),
    entries: state.natTables.flatMap((table) => table.entries),
    labelOf: (nodeId) => labelOf(topology, nodeId),
  };
}

/** The translation the router made on a delivered trace. */
function translationOf(trace: PacketTrace | null): NatTranslation | undefined {
  if (trace?.status !== 'delivered') return undefined;
  return trace.hops.find((hop) => hop.natTranslation)?.natTranslation;
}

/**
 * A reply delivered to Client B, its destination put back by the table, while
 * another machine at home holds a line with the same outside address.
 */
function replySharedFacts(observation: NatObservation) {
  const { trace } = observation;
  const back = translationOf(trace);
  if (!trace || !back || trace.dstNodeId !== 'client-2') return null;
  if (back.type !== 'snat' || back.preDstIp === back.postDstIp) return null;
  const mine = observation.entries.find(
    (entry) =>
      entry.type === 'snat' &&
      entry.insideLocalIp === back.postDstIp &&
      entry.insideGlobalPort === back.preDstPort,
  );
  const other = observation.entries.find(
    (entry) =>
      entry.type === 'snat' &&
      entry.insideLocalIp !== back.postDstIp &&
      entry.insideGlobalIp === back.preDstIp,
  );
  return mine && other ? { trace, back, mine, other } : null;
}

/** A packet from outside delivered by a rule set in advance (port forwarding), not by a reply line. */
function forwardedInFacts(observation: NatObservation) {
  const { trace } = observation;
  const rewrite = translationOf(trace);
  if (!trace || rewrite?.type !== 'dnat') return null;
  return { trace, rewrite };
}

const homeName = (ip: string) => NAT_HOME_NODE[ip]?.label ?? ip;

export function natChallenges(observation: NatObservation): Challenge[] {
  const nameOf = observation.labelOf;
  return [
    simChallenge({
      id: 'reply-shared',
      goal: {
        en: 'While Client A uses the same outside address, get the Internet Host’s reply back to Client B.',
        ja: 'Client A も同じ外側の住所を使っている状態で、Internet Host の返事を Client B に届けてください。',
      },
      hint: {
        en: 'The reply is addressed to the address both machines share. What else in it can the router use to pick the machine?',
        ja: '返事のあて先は、2 台が共有している住所です。ルータは、ほかに何を見て機器を選べるでしょうか？',
      },
      placeholder: {
        en: 'When several machines share one address, the router picks the machine for a reply by its port number, from the translation table.',
        ja: '複数の機器が 1 つの住所を共有しているとき、ルータは変換表のポート番号で、返事を渡す機器を選びます。',
      },
      facts: replySharedFacts(observation),
      why: ({ trace, back, mine, other }) => {
        const router = nameOf(trace.hops.find((hop) => hop.natTranslation)?.nodeId ?? '');
        const b = homeName(mine.insideLocalIp);
        const a = homeName(other.insideLocalIp);
        return {
          en: `The reply came to ${back.preDstIp}:${back.preDstPort}. ${a} goes out as ${other.insideGlobalIp} too (${other.insideLocalIp}:${other.insideLocalPort} ↔ ${other.insideGlobalIp}:${other.insideGlobalPort}), so the address alone could not say whose reply it was. Port ${back.preDstPort} could: ${router}’s table has ${mine.insideLocalIp}:${mine.insideLocalPort} ↔ ${mine.insideGlobalIp}:${mine.insideGlobalPort}, so it put the destination back to ${back.postDstIp}:${back.postDstPort} and handed it to ${b}.`,
          ja: `返事は ${back.preDstIp}:${back.preDstPort} あてに来ました。${a} も ${other.insideGlobalIp} として外へ出ているので（${other.insideLocalIp}:${other.insideLocalPort} ↔ ${other.insideGlobalIp}:${other.insideGlobalPort}）、住所だけではだれへの返事か決まりません。決め手はポート ${back.preDstPort} です。${router} の変換表には ${mine.insideLocalIp}:${mine.insideLocalPort} ↔ ${mine.insideGlobalIp}:${mine.insideGlobalPort} があるので、宛先を ${back.postDstIp}:${back.postDstPort} に戻して ${b} に渡しました。`,
        };
      },
    }),
    simChallenge({
      id: 'forward-in',
      goal: {
        en: 'Get a packet from outside to Client A that Client A never asked for.',
        ja: 'Client A が頼んでいないのに、外からのパケットが Client A に届くようにしてください。',
      },
      hint: {
        en: 'A reply finds its way in by the line its own send left in the table. What else can let a packet in when no send left a line?',
        ja: '返事は、自分の送信が変換表に残した行をたよりに中へ入ります。どの送信も行を残していないとき、ほかに何があればパケットは中へ入れるでしょうか？',
      },
      placeholder: {
        en: 'A packet from outside with no line from a send inside gets in only by a rule set in advance (port forwarding).',
        ja: '中からの送信が残した行がないパケットは、前もって決めた決まり（ポートフォワード）があるときだけ中へ入れます。',
      },
      facts: forwardedInFacts(observation),
      why: ({ trace, rewrite }) => {
        const router = nameOf(trace.hops.find((hop) => hop.natTranslation)?.nodeId ?? '');
        const home = nameOf(trace.dstNodeId);
        return {
          en: `${rewrite.preSrcIp}:${rewrite.preSrcPort} sent to ${rewrite.preDstIp}:${rewrite.preDstPort}, a connection no one at home had opened. ${router} had a port-forwarding rule for port ${rewrite.preDstPort}: it rewrote the destination to ${rewrite.postDstIp}:${rewrite.postDstPort} (DNAT) and handed it to ${home}. A reply, by contrast, gets in only through the line its own send left.`,
          ja: `${rewrite.preSrcIp}:${rewrite.preSrcPort} が ${rewrite.preDstIp}:${rewrite.preDstPort} に送りました。家の中のだれも始めていない通信です。${router} にはポート ${rewrite.preDstPort} のポートフォワードの決まりがあったので、宛先を ${rewrite.postDstIp}:${rewrite.postDstPort} に書き換え（DNAT）、${home} に渡しました。返事のほうは、自分の送信が残した行があるときだけ中へ入れます。`,
        };
      },
    }),
  ];
}
