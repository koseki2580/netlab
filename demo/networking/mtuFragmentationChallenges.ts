/**
 * Challenges for the MTU and fragmentation lesson (REQ-449): goals reached with
 * the tunnel MTU, the DF bit, the ping's data size and the send button, each checked against
 * what the simulation engine did with the learner's last packet — its
 * fragments, the "fragmentation needed" answer, and the path MTU Host A keeps.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import { buildFragmentedEchoTopology } from '../../src/scenarios/fragmented-echo';
import { buildEchoPacket, pathMtuOf, pmtudDataBytes, readFragNeeded } from './pmtud';
import { currentTrace, packetEndsWith, sendKeeping, simChallenge } from './simChallengeKit';

/** The data the lesson's ping carries. */
export const MTU_PING_PAYLOAD_BYTES = 1200;
const IP_HEADER_BYTES = 20;
const ICMP_HEADER_BYTES = 8;
const HOST_B = 'host-b';

const hostBIpOf = (topology: NetworkTopology) => {
  const ip = topology.nodes.find((node) => node.id === HOST_B)?.data.ip;
  return typeof ip === 'string' ? ip : null;
};

/** The largest ICMP data the lesson lets Host A send: a whole packet of 1500 bytes. */
export const MTU_PING_MAX_DATA_BYTES = 1472;

/** The MTU of Host A's and Host B's own links (Ethernet). */
export const MTU_HOST_LINK_BYTES = 1500;

/**
 * The lesson's network: the fragmented-echo scenario at the slider's tunnel
 * MTU, with the two host links at Ethernet's 1500 bytes (REQ-497), so the
 * engine enforces the MTU the diagram labels them with.
 */
export function mtuLessonTopology(tunnelMtu: number): NetworkTopology {
  const topology = buildFragmentedEchoTopology(tunnelMtu);
  return {
    ...topology,
    edges: topology.edges.map((edge) =>
      edge.id === 'e-tunnel'
        ? edge
        : { ...edge, data: { ...edge.data, mtuBytes: MTU_HOST_LINK_BYTES } },
    ),
  };
}

/**
 * What pressing the lesson's ping did: sent it, or — Host A knowing a path MTU
 * smaller than a DF packet — refused it before it left (REQ-495), as a real
 * stack answers "message too long".
 */
export type MtuPingOutcome =
  | { readonly kind: 'sent' }
  | { readonly kind: 'none' }
  | {
      readonly kind: 'refused';
      readonly dataBytes: number;
      readonly ipBytes: number;
      readonly pathMtu: number;
      /** The ICMP data that makes a packet exactly the path MTU. */
      readonly fitDataBytes: number;
    };

/**
 * The lesson's send button, called by the page and by the tests alike: a ping
 * from Host A to Host B with the DF bit and the data size the learner picked,
 * sent again keeping what the devices learned (`engine.reset`), by
 * `sendPacket` (the page's).
 */
export function mtuLessonActions(
  engine: SimulationEngine,
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<unknown>,
) {
  return {
    ping: async (
      df: boolean,
      dataBytes: number = MTU_PING_PAYLOAD_BYTES,
    ): Promise<MtuPingOutcome> => {
      // Host A applies its path MTU to DF packets only; without DF it sends the
      // packet as it is and R1 splits it (the lesson does not model a sender
      // that fragments at the source).
      const hostBIp = hostBIpOf(topology);
      const pathMtu = hostBIp ? pathMtuOf(engine, hostBIp) : null;
      const ipBytes = dataBytes + ICMP_HEADER_BYTES + IP_HEADER_BYTES;
      if (df && pathMtu !== null && ipBytes > pathMtu) {
        return {
          kind: 'refused',
          dataBytes,
          ipBytes,
          pathMtu,
          fitDataBytes: pmtudDataBytes(pathMtu),
        };
      }
      const packet = buildEchoPacket(topology, df, dataBytes);
      if (!packet) return { kind: 'none' };
      await sendKeeping(engine, () => sendPacket(packet));
      return { kind: 'sent' };
    },
    /** Host A forgets every path MTU it learned, as its cache entries would age out. */
    forgetPathMtu: () => engine.clearPathMtuCaches(),
  };
}

/** The last packet as Host A sent it: its DF bit and its sizes. */
export interface SentPacket {
  readonly df: boolean;
  readonly dataBytes: number;
  readonly ipBytes: number;
}

export function sentPacketOf(packet: InFlightPacket | null): SentPacket | null {
  const ip = packet?.frame.payload;
  if (!ip || !('srcIp' in ip)) return null;
  const icmp = ip.payload;
  const data = 'data' in icmp && typeof icmp.data === 'string' ? icmp.data : null;
  if (data === null) return null;
  return {
    df: ip.flags?.df === true,
    dataBytes: data.length,
    ipBytes: data.length + ICMP_HEADER_BYTES + IP_HEADER_BYTES,
  };
}

/** What the engine did with the last packet, and what Host A learned. */
export interface MtuObservation {
  readonly trace: PacketTrace | null;
  readonly sent: SentPacket | null;
  /** The tunnel's MTU, as the engine's topology has it. */
  readonly tunnelMtu: number | undefined;
  /** The path MTU to Host B that Host A remembers, or null. */
  readonly pathMtu: number | null;
}

/** The engine's state as the lesson reads it. */
export function mtuObservation(
  state: SimulationState,
  topology: NetworkTopology,
  engine: SimulationEngine,
): MtuObservation {
  const hostBIp = hostBIpOf(topology);
  const tunnel = topology.edges.find((edge) => edge.id === 'e-tunnel')?.data?.mtuBytes;
  // The trace and the packet only when they belong together: right after a send,
  // the engine already has the new packet while the old trace is still on screen.
  const trace = currentTrace(state);
  const last = trace ? engine.getLastPacket() : null;
  const own = trace !== null && last !== null && trace.packetId === last.id;
  return {
    trace: own ? trace : null,
    sent: own ? sentPacketOf(last) : null,
    tunnelMtu: typeof tunnel === 'number' ? tunnel : undefined,
    pathMtu: hostBIp ? pathMtuOf(engine, hostBIp) : null,
  };
}

/** Delivered to Host B without a single fragment. */
const arrivedWhole = (trace: PacketTrace) =>
  packetEndsWith(trace, 'deliver') && !trace.hops.some((hop) => hop.action === 'fragment');

/** The 1200-byte ping, delivered in one piece. */
function pingWhole(observation: MtuObservation) {
  const { trace, sent, tunnelMtu } = observation;
  if (!trace || !sent || tunnelMtu === undefined) return null;
  if (sent.dataBytes !== MTU_PING_PAYLOAD_BYTES || !arrivedWhole(trace)) return null;
  const tunnelHop = trace.hops.find(
    (hop) => hop.event === 'forward' && hop.activeEdgeId === 'e-tunnel',
  );
  return {
    ...sent,
    tunnelMtu,
    router: tunnelHop?.nodeLabel ?? '',
    egress: tunnelHop?.egressInterfaceName ?? '',
  };
}

/** A router refused a DF packet one byte bigger than its next link, and Host A heard it. */
function refusedByOneByte(observation: MtuObservation) {
  const { trace, sent, pathMtu } = observation;
  if (!trace || !sent || !sent.df) return null;
  const answer = readFragNeeded(trace);
  const heard = trace.hops.some(
    (hop, at) =>
      at > trace.hops.findIndex((h) => h.event === 'drop') &&
      hop.event === 'deliver' &&
      hop.nodeId === trace.srcNodeId,
  );
  if (!answer || !heard || sent.ipBytes !== answer.reportedMtu + 1) return null;
  return { ...answer, ...sent, pathMtu };
}

/** After Host A learned the path MTU, a DF packet exactly that size, delivered whole. */
function fitPathMtu(observation: MtuObservation) {
  const { trace, sent, pathMtu } = observation;
  if (!trace || !sent || pathMtu === null || !sent.df) return null;
  if (sent.ipBytes !== pathMtu || !arrivedWhole(trace)) return null;
  return { ...sent, pathMtu };
}

export function mtuFragmentationChallenges(observation: MtuObservation): Challenge[] {
  return [
    simChallenge({
      id: 'ping-whole',
      goal: {
        en: 'Get the 1200-byte ping to Host B in one piece: not a single fragment.',
        ja: '1200 バイトの ping を、断片に分けずに 1 つのまま Host B へ届けてください。',
      },
      hint: {
        en: 'A router splits a packet that is bigger than the next link’s MTU. How big is the whole packet, with its headers?',
        ja: 'ルータがパケットを分けるのは、次のリンクの MTU より大きいときです。ヘッダまで含めると、パケット全体は何バイトでしょうか？',
      },
      placeholder: {
        en: 'A packet no bigger than the MTU of every link on the way crosses them whole.',
        ja: '途中のどのリンクの MTU よりも大きくないパケットは、分けられずにそのまま通ります。',
      },
      facts: pingWhole(observation),
      why: (facts) => ({
        en: `The ping is ${facts.ipBytes} bytes on the wire: ${facts.dataBytes} of data + ${ICMP_HEADER_BYTES} of ICMP header + ${IP_HEADER_BYTES} of IP header. The tunnel MTU is ${facts.tunnelMtu}, so it fits: ${facts.router} sent it out ${facts.egress} whole, and Host B had nothing to reassemble. The data alone is not what must fit; the headers count too.`,
        ja: `この ping は回線上で ${facts.ipBytes} バイトです（データ ${facts.dataBytes} + ICMP ヘッダ ${ICMP_HEADER_BYTES} + IP ヘッダ ${IP_HEADER_BYTES}）。トンネルの MTU は ${facts.tunnelMtu} なので収まり、${facts.router} は ${facts.egress} からそのまま送り出しました。Host B で組み立て直すものもありません。収まらなければならないのはデータだけではなく、ヘッダも含めた大きさです。`,
      }),
    }),
    simChallenge({
      id: 'refused',
      goal: {
        en: 'With DF set, send a ping that is just one byte too big for the tunnel, so that R1 refuses it.',
        ja: 'DF を立てて、トンネルにちょうど 1 バイトだけ大きすぎる ping を送り、R1 に断らせてください。',
      },
      hint: {
        en: 'The tunnel MTU counts the whole IP packet. Besides the data you choose, which headers does the ping carry, and how big are they?',
        ja: 'トンネルの MTU は、IP パケット全体の大きさで数えます。選んだデータのほかに、ping はどのヘッダを何バイト運ぶでしょうか？',
      },
      placeholder: {
        en: 'A packet that may not be split and does not fit is dropped, and the router says which size fits.',
        ja: '分けてはいけないのに収まらないパケットは捨てられ、ルータはどの大きさなら通るかを知らせます。',
      },
      facts: refusedByOneByte(observation),
      why: (facts) => ({
        en: `The ping was ${facts.ipBytes} bytes (${facts.dataBytes} of data + ${ICMP_HEADER_BYTES} of ICMP header + ${IP_HEADER_BYTES} of IP header) with DF set, and the next link carries at most ${facts.reportedMtu}: one byte too many. ${facts.routerLabel} was not allowed to split it, so it dropped it and sent Host A ICMP “fragmentation needed” (type 3, code 4) carrying MTU ${facts.reportedMtu}.${facts.pathMtu !== null ? ` Host A then remembered ${facts.pathMtu} as its path MTU to Host B.` : ''}`,
        ja: `ping は DF 付きの ${facts.ipBytes} バイト（データ ${facts.dataBytes} + ICMP ヘッダ ${ICMP_HEADER_BYTES} + IP ヘッダ ${IP_HEADER_BYTES}）で、次のリンクが運べるのは ${facts.reportedMtu} バイトまでです。1 バイトだけ収まりません。${facts.routerLabel} は分けることを禁じられているので、パケットを捨て、MTU ${facts.reportedMtu} を載せた ICMP「fragmentation needed」（タイプ 3、コード 4）を Host A に返しました。${facts.pathMtu !== null ? `この時点で Host A は、Host B への Path MTU として ${facts.pathMtu} を覚えました。` : ''}`,
      }),
    }),
    simChallenge({
      id: 'fit-path-mtu',
      goal: {
        en: 'Once Host A has learned its path MTU, send with DF set the biggest ping that still reaches Host B whole.',
        ja: 'Host A が Path MTU を覚えたあとで、DF を立てたまま、Host B へ 1 つのまま届く一番大きい ping を送ってください。',
      },
      hint: {
        en: 'The router that refused told Host A a number. Is that number the data size, or the size of the whole packet?',
        ja: 'ping を断ったルータは、ある数を Host A に知らせました。その数はデータの大きさでしょうか、パケット全体の大きさでしょうか？',
      },
      placeholder: {
        en: 'A sender that remembers the path MTU will not send a DF packet bigger than it, so what it does send passes whole.',
        ja: 'Path MTU を覚えた送り主は、それより大きい DF 付きのパケットを送らないので、送ったパケットは分けられずに通ります。',
      },
      facts: fitPathMtu(observation),
      why: (facts) => ({
        en: `Host A had learned a path MTU of ${facts.pathMtu} to Host B, and you sent ${facts.ipBytes} bytes (${facts.dataBytes} of data + ${ICMP_HEADER_BYTES + IP_HEADER_BYTES} of headers) with DF set: exactly the path MTU. That fits every link, so it reached Host B whole, with no fragment and no ICMP. One byte of data more and it would not even have left: Host A itself refuses any bigger DF ping (“message too long”) until it forgets the path MTU. This is path MTU discovery (RFC 1191): the sender, not the router, keeps the packets small enough.`,
        ja: `Host A は Host B への Path MTU ${facts.pathMtu} を覚えていて、あなたは DF を立てて ${facts.ipBytes} バイト（データ ${facts.dataBytes} + ヘッダ ${ICMP_HEADER_BYTES + IP_HEADER_BYTES}）で送りました。ちょうど Path MTU の大きさです。どのリンクにも収まるので、断片にも ICMP にもならずに Host B へ届いています。データがあと 1 バイト多ければ、送り出されもしませんでした。Path MTU を忘れるまで、それより大きい DF 付きの ping は Host A 自身が断ります（「message too long」）。これが経路 MTU 探索（RFC 1191）です。パケットを収まる大きさに保つのはルータではなく、送り主です。`,
      }),
    }),
  ];
}
