/**
 * The question each shape lesson asks before its packet goes (REQ-690), and
 * what the recorded trace answers: every answer and reason is read from the
 * send the learner made, never written into the lesson.
 */
import type { Bilingual } from '../components/LessonChallenges';
import type { PhonePositions } from '../components/LessonPanel';
import { isNeighborLookupHop, type PacketHop, type PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

export interface BasicPrediction {
  readonly id: string;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  /** The option the trace shows to be right. */
  readonly answer: (trace: PacketTrace, topology: NetworkTopology) => string | undefined;
  readonly why: (trace: PacketTrace, topology: NetworkTopology) => Bilingual | undefined;
}

/** The sender's hop on which the packet really leaves it, its frame addressed. */
function departure(trace: PacketTrace): PacketHop | undefined {
  return (
    trace.hops.find((hop) => hop.event === 'forward' && hop.nodeId === trace.srcNodeId) ??
    trace.hops.find((hop) => hop.event === 'create')
  );
}

const arpRequest = (trace: PacketTrace) => trace.hops.find((hop) => hop.event === 'arp-request');

/** Minimal: the packet, or the question for the Server's MAC address before it? */
export const MINIMAL_PREDICTION: BasicPrediction = {
  id: 'first',
  question: {
    en: 'The Client knows the Server’s IP address, 10.0.0.2. What crosses the cable first?',
    ja: 'Client は Server の IP アドレス 10.0.0.2 を知っています。ケーブルを最初に通るのは何でしょう？',
  },
  options: [
    { id: 'packet', label: { en: 'The packet itself', ja: 'パケットそのもの' } },
    {
      id: 'arp',
      label: {
        en: 'A question: “Who has 10.0.0.2?”',
        ja: '「10.0.0.2 を持っているのは誰？」という問い合わせ',
      },
    },
  ],
  answer: (trace) => (arpRequest(trace) ? 'arp' : 'packet'),
  why: (trace) => {
    const mac = departure(trace)?.dstMac;
    if (!mac) return undefined;
    return arpRequest(trace)
      ? {
          en: `A frame on the cable is addressed to a MAC address, and the Client knew only the IP address. So it asked first (ARP), the Server answered “${mac}”, and then the packet left.`,
          ja: `ケーブルを通るフレームの宛先は MAC アドレスですが、Client が知っていたのは IP アドレスだけです。そこで先に問い合わせ（ARP）、Server が「${mac}」と答え、それからパケットが出ました。`,
        }
      : {
          en: `The Client still remembered the Server’s MAC address, ${mac}, from the send before, so it did not ask again: the packet left at once.`,
          ja: `Client は前に送ったときの Server の MAC アドレス ${mac} を覚えていたので、問い合わせずに、すぐパケットを出しました。`,
        };
  },
};

/** Three-Tier: is the frame addressed to the switch it enters, or to the Server? */
export const THREE_TIER_PREDICTION: BasicPrediction = {
  id: 'mac',
  question: {
    en: 'The Client’s cable goes to SW-1, not to the Server. Whose MAC address does the Client write as the destination of the frame?',
    ja: 'Client のケーブルがつながっているのは Server ではなく SW-1 です。Client はフレームの宛先に、どの機器の MAC アドレスを書くでしょう？',
  },
  options: [
    { id: 'switch', label: { en: 'SW-1’s', ja: 'SW-1 のもの' } },
    { id: 'server', label: { en: 'The Server’s', ja: 'Server のもの' } },
  ],
  answer: (trace, topology) => {
    const mac = departure(trace)?.dstMac;
    if (!mac) return undefined;
    const ofSwitch = topology.nodes.some((node) =>
      node.data.ports?.some((port) => port.macAddress === mac),
    );
    return ofSwitch ? 'switch' : 'server';
  },
  why: (trace) => {
    const sent = departure(trace);
    const got = trace.hops.find((hop) => hop.event === 'deliver');
    if (!sent?.dstMac || !got) return undefined;
    return {
      en: `The frame left the Client for ${sent.dstMac} and reached ${got.nodeLabel} still addressed to ${got.dstMac}. A switch is not a destination: it reads the address, picks the port that leads there, and passes the frame on unchanged.`,
      ja: `フレームは ${sent.dstMac} 宛てに Client を出て、宛先が ${got.dstMac} のまま ${got.nodeLabel} に着きました。スイッチは宛先になりません。宛先を読み、そこへつながるポートを選んで、フレームをそのまま渡します。`,
    };
  },
};

/** Star: once the Server's MAC address is known, who else gets the packet? */
export const STAR_PREDICTION: BasicPrediction = {
  id: 'who',
  question: {
    en: 'Five devices share SW-1. Once Client-1 has the Server’s MAC address, which of them does SW-1 hand the packet to?',
    ja: 'SW-1 には 5 台がつながっています。Client-1 が Server の MAC アドレスを知ったあと、SW-1 がパケットを渡すのはどれでしょう？',
  },
  options: [
    { id: 'all', label: { en: 'All of the other four', ja: 'ほかの 4 台すべて' } },
    { id: 'server', label: { en: 'The Server only', ja: 'Server だけ' } },
  ],
  answer: (trace, topology) => {
    const got = receivers(trace);
    if (got.size === 0) return undefined;
    const others = topology.nodes.filter(
      (node) => node.data.role === 'client' && got.has(node.id),
    ).length;
    return others === 0 ? 'server' : 'all';
  },
  why: (trace) => {
    const out = trace.hops.find((hop) => hop.event === 'forward' && hop.nodeId === 'switch-1');
    if (!out) return undefined;
    return {
      en: `SW-1 read the destination MAC address, ${out.dstMac}, and sent the packet out of one port, to the Server. Client-2, 3 and 4 never saw it.`,
      ja: `SW-1 は宛先の MAC アドレス ${out.dstMac} を読み、Server につながる 1 つのポートだけから送り出しました。Client-2、3、4 には届いていません。`,
    };
  },
};

/** The devices the packet itself (not its address lookup) ended at. */
function receivers(trace: PacketTrace): Set<string> {
  return new Set(
    trace.hops
      .filter(
        (hop) => !isNeighborLookupHop(hop) && (hop.event === 'deliver' || hop.event === 'drop'),
      )
      .map((hop) => hop.nodeId),
  );
}

/**
 * The star on a phone. Three to a row in reading order drew SW-1 in a corner
 * and its links through the clients, so the star looked like a chain. SW-1
 * stands between Client-3 and Client-4, the Server alone under it: with the
 * Server beside Client-3 and Client-4 their links ran through it.
 */
export const STAR_PHONE_POSITIONS: PhonePositions = {
  'client-1': { x: 0, y: 0 },
  'client-2': { x: 250, y: 0 },
  'client-3': { x: 0, y: 105 },
  'switch-1': { x: 125, y: 105 },
  'client-4': { x: 250, y: 105 },
  'server-1': { x: 125, y: 210 },
};

/**
 * The star's three rows take more of a phone's height than the 38% most
 * lessons keep, or its names were drawn about 5px high (REQ-603).
 */
export const STAR_PINNED_SHARE = 0.52;
