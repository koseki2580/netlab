/**
 * Challenges for the MTU and fragmentation lesson (REQ-449): goals reached with
 * the tunnel MTU, the DF bit and the two send buttons, each checked against
 * what the simulation engine did with the learner's last packet — its
 * fragments, the "fragmentation needed" answer, and the path MTU Host A keeps.
 */
import type { Challenge } from '../components/LessonChallenges';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace, SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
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

/**
 * The lesson's two send buttons, called by the page and by the tests alike.
 * Both send again keeping what the devices learned (`engine.reset`), by
 * `sendPacket` (the page's). `resendAtPathMtu` sends a packet exactly the size
 * of the path MTU Host A has learned, with DF set; `onPacket` sees it first.
 */
export function mtuLessonActions(
  engine: SimulationEngine,
  topology: NetworkTopology,
  sendPacket: (packet: InFlightPacket) => Promise<unknown>,
) {
  return {
    ping: async (df: boolean) => {
      const packet = buildEchoPacket(topology, df, MTU_PING_PAYLOAD_BYTES);
      if (!packet) return;
      await sendKeeping(engine, () => sendPacket(packet));
    },
    resendAtPathMtu: async (onPacket?: (packet: InFlightPacket) => void) => {
      const hostBIp = hostBIpOf(topology);
      const pathMtu = hostBIp ? pathMtuOf(engine, hostBIp) : null;
      if (pathMtu === null) return;
      const packet = buildEchoPacket(topology, true, pmtudDataBytes(pathMtu));
      if (!packet) return;
      onPacket?.(packet);
      await sendKeeping(engine, () => sendPacket(packet));
    },
  };
}

/** The last packet as Host A sent it: its DF bit and its sizes. */
interface SentPacket {
  readonly df: boolean;
  readonly dataBytes: number;
  readonly ipBytes: number;
}

function sentPacketOf(packet: InFlightPacket | null): SentPacket | null {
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
  return {
    trace: currentTrace(state),
    sent: sentPacketOf(engine.getLastPacket()),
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

/** A router refused the packet with "fragmentation needed", and Host A heard it. */
function refusedWithMtu(observation: MtuObservation) {
  const { trace, sent, pathMtu } = observation;
  if (!trace || !sent) return null;
  const answer = readFragNeeded(trace);
  const heard = trace.hops.some(
    (hop, at) =>
      at > trace.hops.findIndex((h) => h.event === 'drop') &&
      hop.event === 'deliver' &&
      hop.nodeId === trace.srcNodeId,
  );
  if (!answer || !heard) return null;
  return { ...answer, ipBytes: sent.ipBytes, pathMtu };
}

/** A DF packet sized to the learned path MTU, delivered whole. */
function fitPathMtu(observation: MtuObservation) {
  const { trace, sent, pathMtu } = observation;
  if (!trace || !sent || pathMtu === null || !sent.df) return null;
  if (sent.ipBytes > pathMtu || !arrivedWhole(trace)) return null;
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
        en: 'Make a router refuse the ping and tell Host A how big a packet may be.',
        ja: 'ルータが ping を断り、どれだけの大きさまでなら通るかを Host A に知らせるようにしてください。',
      },
      hint: {
        en: 'A router splits a packet that is too big, unless the sender forbade it. What does the router do then?',
        ja: '大きすぎるパケットはルータが分けますが、送り主がそれを禁じていることがあります。そのとき、ルータはどうするでしょうか？',
      },
      placeholder: {
        en: 'A packet that may not be split and does not fit is dropped, and the router says which size fits.',
        ja: '分けてはいけないのに収まらないパケットは捨てられ、ルータはどの大きさなら通るかを知らせます。',
      },
      facts: refusedWithMtu(observation),
      why: (facts) => ({
        en: `The ping was ${facts.ipBytes} bytes with DF set, and the next link carries at most ${facts.reportedMtu}. ${facts.routerLabel} was not allowed to split it, so it dropped it and sent Host A ICMP “fragmentation needed” (type 3, code 4) carrying MTU ${facts.reportedMtu}.${facts.pathMtu !== null ? ` Host A now remembers ${facts.pathMtu} as its path MTU to Host B.` : ''}`,
        ja: `ping は DF 付きの ${facts.ipBytes} バイトで、次のリンクが運べるのは ${facts.reportedMtu} バイトまでです。${facts.routerLabel} は分けることを禁じられているので、パケットを捨て、MTU ${facts.reportedMtu} を載せた ICMP「fragmentation needed」（タイプ 3、コード 4）を Host A に返しました。${facts.pathMtu !== null ? `Host A は Host B への Path MTU として ${facts.pathMtu} を覚えています。` : ''}`,
      }),
    }),
    simChallenge({
      id: 'fit-path-mtu',
      goal: {
        en: 'With DF set and the tunnel MTU as it is, get a packet to Host B whole.',
        ja: 'DF を立てたまま、トンネルの MTU も変えずに、パケットを 1 つのまま Host B へ届けてください。',
      },
      hint: {
        en: 'The router that refused the ping said a number. What can Host A do with it?',
        ja: 'ping を断ったルータは、ある数を知らせてきました。Host A はそれをどう使えるでしょうか？',
      },
      placeholder: {
        en: 'A sender that remembers the path MTU sends packets no bigger than it, and they pass whole.',
        ja: 'Path MTU を覚えた送り主は、それ以下の大きさで送るので、パケットは分けられずに通ります。',
      },
      facts: fitPathMtu(observation),
      why: (facts) => ({
        en: `Host A had learned a path MTU of ${facts.pathMtu} to Host B, so it sent ${facts.ipBytes} bytes (${facts.dataBytes} of data + ${ICMP_HEADER_BYTES + IP_HEADER_BYTES} of headers) with DF set. That fits every link, so it reached Host B whole, with no fragment and no ICMP. This is path MTU discovery (RFC 1191): the sender, not the router, makes the packets smaller.`,
        ja: `Host A は Host B への Path MTU ${facts.pathMtu} を覚えていたので、DF を立てて ${facts.ipBytes} バイト（データ ${facts.dataBytes} + ヘッダ ${ICMP_HEADER_BYTES + IP_HEADER_BYTES}）で送りました。どのリンクにも収まるので、断片にも ICMP にもならずに Host B へ届いています。これが経路 MTU 探索（RFC 1191）です。パケットを小さくするのはルータではなく、送り主です。`,
      }),
    }),
  ];
}
