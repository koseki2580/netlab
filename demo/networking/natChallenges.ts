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

/** A connection the Internet Host saw, and so can answer. */
export interface NatLastOut {
  readonly from: string;
  readonly seen: { readonly ip: string; readonly port: number };
  readonly serverIp: string;
  readonly serverPort: number;
}

/** The ports the learner may send to from outside, at the router's outside address. */
export const NAT_INBOUND_PORTS = [80, 1024, 8080] as const;
export type NatInboundPort = (typeof NAT_INBOUND_PORTS)[number];

/**
 * Every connection the Internet Host has seen, one per address and port it
 * saw (the latest send on each), in port order. A reply answers one of them:
 * the address and port the server saw, read from that send's trace by the rule
 * the engine's own TCP uses (RFC 3022 §2.2, REQ-381). The learner picks which,
 * so getting the reply to the right machine needs the router's table.
 */
export function natConnectionsSeen(state: SimulationState): NatLastOut[] {
  const byPort = new Map<string, NatLastOut>();
  for (const sent of state.traces) {
    if (!sent.packetId.startsWith('nat-snat') || sent.status !== 'delivered') continue;
    const seen = peerSeenBy(sent, 'server-1');
    const atServer = sent.hops.find((hop) => hop.nodeId === 'server-1' && hop.event === 'deliver');
    if (!seen || atServer?.dstPort === undefined) continue;
    byPort.set(`${seen.ip}:${seen.port}`, {
      from: sent.hops[0]!.srcIp,
      seen,
      serverIp: atServer.dstIp,
      serverPort: atServer.dstPort,
    });
  }
  return [...byPort.values()].sort((left, right) => left.seen.port - right.seen.port);
}

/** The lesson's send buttons, called by the page and by the tests alike. */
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
    /** The Internet Host answers one connection it saw: to the shared address and the port the router chose. */
    sendReply: async (connection: NatLastOut) => {
      const replyTo = NAT_HOME_NODE[connection.from];
      if (!replyTo) return;
      await sendPacket(
        makePacket(
          'nat-reply',
          'server-1',
          replyTo.id,
          connection.serverIp,
          connection.seen.ip,
          connection.serverPort,
          connection.seen.port,
          true,
        ),
      );
    },
    /** A new connection from outside, to the router's outside address on the port chosen. */
    sendInbound: (port: NatInboundPort) =>
      sendPacket(
        makePacket('nat-dnat', 'server-1', 'client-1', '198.51.100.10', '203.0.113.1', 55000, port),
      ),
  };
}

/** What the engine did: the trace on screen, the router's translations, the devices' names. */
export interface NatObservation {
  readonly trace: PacketTrace | null;
  readonly entries: readonly NatEntry[];
  readonly labelOf: (nodeId: string) => string;
}

/**
 * The trace of the learner's last send, and only that one: an older trace
 * picked in the timeline was made under an older table (a reply to B sent
 * while B was alone must not count once A has sent too).
 */
function lastSendTrace(state: SimulationState): PacketTrace | null {
  const shown = currentTrace(state);
  return shown !== null && shown === state.traces[state.traces.length - 1] ? shown : null;
}

export function natObservation(state: SimulationState, topology: NetworkTopology): NatObservation {
  return {
    trace: lastSendTrace(state),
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
        en: 'The Internet Host knows only the address and port it saw, and both machines share the address. Which port belongs to Client B, and where is that written down?',
        ja: 'Internet Host が知っているのは、自分から見えた住所とポートだけで、住所は 2 台で共有しています。Client B のものはどのポートで、それはどこに書いてあるでしょうか？',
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
        en: 'A reply finds its way in by the line its own send left in the table. With no such line, what else in R-Edge’s settings can let a packet in, and on which port?',
        ja: '返事は、自分の送信が変換表に残した行をたよりに中へ入ります。その行がないとき、R-Edge の設定のうち何があればパケットは中へ入れるでしょうか？ それはどのポートでしょうか？',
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
