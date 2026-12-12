/**
 * Challenges for the UDP lesson (REQ-449): a goal reached by choosing the port
 * and sending, checked against the datagram the simulation engine delivered on
 * the learner's last send — not against the number typed in the field.
 */
import type { Challenge } from '../components/LessonChallenges';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import { fragment } from '../../src/simulation/fragmentation';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { currentTrace, labelOf, simChallenge } from './simChallengeKit';

/** The well-known port of a DNS server (RFC 1035 §4.2.1). */
export const DNS_PORT = 53;

/** The Client's ephemeral source port on every send. */
const CLIENT_PORT = 49200;

/** The largest IP packet one Ethernet link carries in one piece. */
export const LINK_MTU = 1500;
/** The IP identification the lesson's Client puts on the pieces of its large datagram. */
const LARGE_DATAGRAM_ID = 0x2a2a;

/** One UDP datagram from the Client to the Server's `port`, as the lesson sends it. */
export function udpDatagram(
  topology: NetworkTopology,
  port: number,
  payloadText: string,
): InFlightPacket | null {
  const srcNode = topology.nodes.find((n) => n.id === 'client-1');
  const dstNode = topology.nodes.find((n) => n.id === 'server-1');
  if (!srcNode || !dstNode) return null;
  const srcIp = typeof srcNode.data.ip === 'string' ? srcNode.data.ip : '';
  const dstIp = typeof dstNode.data.ip === 'string' ? dstNode.data.ip : '';
  const srcMac = typeof srcNode.data.mac === 'string' ? srcNode.data.mac : undefined;
  const dstMac = typeof dstNode.data.mac === 'string' ? dstNode.data.mac : undefined;

  return buildUdpPacket({
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    srcIp,
    dstIp,
    srcPort: CLIENT_PORT,
    dstPort: port,
    payload: { layer: 'raw', data: payloadText },
    ...(srcMac !== undefined ? { srcMac } : {}),
    ...(dstMac !== undefined ? { dstMac } : {}),
  });
}

/**
 * The datagram cut as the Client's IP layer cuts it for a 1500-byte link
 * (RFC 791 §2.3), by the simulator's own fragmentation: one packet per piece,
 * all under one identification. The simulator itself cuts packets only at a
 * router, and this network has none (REQ-615).
 */
export function cutForLink(packet: InFlightPacket): InFlightPacket[] {
  return fragment(packet.frame.payload, LINK_MTU, LARGE_DATAGRAM_ID).map((piece, index, all) =>
    all.length === 1
      ? packet
      : {
          ...packet,
          id: `${packet.id}-piece-${index + 1}`,
          frame: { ...packet.frame, payload: piece },
        },
  );
}

/**
 * The lesson's sends, called by the page and by the tests alike: one UDP
 * datagram from the Client to the Server, sent after a reset that keeps what
 * the devices learned; or the large one, sent as the pieces the Client cuts
 * it into, one after another.
 */
export function udpLessonActions(
  engine: Pick<SimulationEngine, 'reset'>,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
  topology: NetworkTopology,
) {
  return {
    send: async (port: number, payloadText: string) => {
      const packet = udpDatagram(topology, port, payloadText);
      if (!packet) return;
      engine.reset();
      await sendPacket(packet);
    },
    /** Send the datagram as its pieces; returns the ids of the packets sent. */
    sendFragmented: async (port: number, payloadText: string): Promise<string[]> => {
      const packet = udpDatagram(topology, port, payloadText);
      if (!packet) return [];
      engine.reset();
      const pieces = cutForLink(packet);
      for (const piece of pieces) await sendPacket(piece);
      return pieces.map((piece) => piece.id);
    },
  };
}

/** What the engine did on the last send, and the devices' names. */
export interface UdpObservation {
  readonly trace: PacketTrace | null;
  readonly labelOf: (nodeId: string) => string;
}

export function udpObservation(state: SimulationState, topology: NetworkTopology): UdpObservation {
  return { trace: currentTrace(state), labelOf: (nodeId) => labelOf(topology, nodeId) };
}

/** A UDP datagram the engine delivered to the Server's DNS port. */
function deliveredToDns(trace: PacketTrace | null) {
  if (trace?.status !== 'delivered') return null;
  const arrival = trace.hops.find((hop) => hop.event === 'deliver');
  if (!arrival || arrival.protocol !== 'UDP' || arrival.dstPort !== DNS_PORT) return null;
  return { trace, arrival };
}

export function udpChallenges(observation: UdpObservation): Challenge[] {
  const nameOf = observation.labelOf;
  return [
    simChallenge({
      id: 'dns-port',
      goal: {
        en: 'Send a datagram that the Server’s name-lookup program (its DNS server) would receive.',
        ja: 'Server の名前を調べるプログラム（DNS サーバ）が受け取るデータグラムを送ってください。',
      },
      hint: {
        en: 'The address already picks the machine. What in the UDP header picks the program on it, and which number does a DNS server listen on?',
        ja: '機器はアドレスですでに決まっています。その中のプログラムを選ぶのは UDP ヘッダのどこで、DNS サーバはどの番号で待っているでしょうか？',
      },
      placeholder: {
        en: 'The IP address picks the machine; the destination port in the 8-byte UDP header picks the program on it.',
        ja: 'IP アドレスで機器を選び、8 バイトの UDP ヘッダにある宛先ポートで、その中のプログラムを選びます。',
      },
      facts: deliveredToDns(observation.trace),
      // RFC 768: the UDP header carries the destination port; RFC 1035 §4.2.1: DNS uses port 53.
      why: ({ trace, arrival }) => {
        const server = nameOf(trace.dstNodeId);
        return {
          en: `The datagram reached ${server} (${arrival.dstIp}) in ${trace.hops.length} steps, from port ${arrival.srcPort} to port ${arrival.dstPort}. The address picked the machine; port ${arrival.dstPort} in the UDP header picked the program, the DNS server that listens there. No handshake came before it and no acknowledgement came back: UDP needs no greeting to deliver a question, which is why a name lookup is usually one datagram each way.`,
          ja: `データグラムはポート ${arrival.srcPort} からポート ${arrival.dstPort} 宛てに、${trace.hops.length} ステップで ${server}（${arrival.dstIp}）に届きました。アドレスで機器が決まり、UDP ヘッダのポート ${arrival.dstPort} で、そこで待っている DNS サーバのプログラムが決まります。その前のあいさつ（ハンドシェイク）も、届いたという返事もありません。UDP はあいさつなしで質問を届けられるので、名前の問い合わせはふつう行きと帰りの 1 通ずつで済みます。`,
        };
      },
    }),
  ];
}
