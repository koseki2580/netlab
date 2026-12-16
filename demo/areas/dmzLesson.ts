/**
 * The zones lesson's trips (REQ-691): which routers a packet crosses between
 * two zones, read from the trace of the learner's own send.
 */
import type { Bilingual } from '../components/LessonChallenges';
import type { PhonePositions } from '../components/LessonPanel';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { InFlightPacket } from '../../src/types/packets';
import { packetEnd, packetLeg, type PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

export interface DmzTrip {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label: Bilingual;
}

export const DMZ_TRIPS: readonly DmzTrip[] = [
  {
    id: 'client-web',
    from: 'client-1',
    to: 'web-server',
    label: { en: 'Client → Web Server', ja: 'Client → Web Server' },
  },
  {
    id: 'internet-web',
    from: 'internet',
    to: 'web-server',
    label: { en: 'Internet → Web Server', ja: 'Internet → Web Server' },
  },
  {
    id: 'internet-client',
    from: 'internet',
    to: 'client-1',
    label: { en: 'Internet → Client', ja: 'Internet → Client' },
  },
];

export const DMZ_OPTIONS = [
  { id: 'fw-1', label: { en: 'FW-1 only', ja: 'FW-1 だけ' } },
  { id: 'fw-2', label: { en: 'FW-2 only', ja: 'FW-2 だけ' } },
  { id: 'both', label: { en: 'Both FW-1 and FW-2', ja: 'FW-1 と FW-2 の両方' } },
  {
    id: 'stopped',
    label: { en: 'It is stopped and does not arrive', ja: '途中で止められて、届かない' },
  },
] as const;

/** The trip's packet, from the sender's address to the receiver's. */
export function dmzPacket(topology: NetworkTopology, trip: DmzTrip): InFlightPacket | null {
  const ipOf = (id: string) => topology.nodes.find((node) => node.id === id)?.data.ip;
  const srcIp = ipOf(trip.from);
  const dstIp = ipOf(trip.to);
  if (!srcIp || !dstIp) return null;
  return buildUdpPacket({
    srcNodeId: trip.from,
    dstNodeId: trip.to,
    srcIp,
    dstIp,
    srcPort: 40000,
    dstPort: 7,
    payload: { layer: 'raw', data: 'hello' },
  });
}

/** The routers that forwarded the packet, in order. */
function routersCrossed(trace: PacketTrace, topology: NetworkTopology): string[] {
  return packetLeg(trace)
    .filter(
      (hop) =>
        hop.event === 'forward' &&
        topology.nodes.find((node) => node.id === hop.nodeId)?.data.role === 'router',
    )
    .map((hop) => hop.nodeId);
}

export function dmzAnswer(trace: PacketTrace, topology: NetworkTopology): string {
  if (packetEnd(trace)?.event !== 'deliver') return 'stopped';
  const routers = routersCrossed(trace, topology);
  return routers.length > 1 ? 'both' : (routers[0] ?? 'stopped');
}

export function dmzWhy(trace: PacketTrace, topology: NetworkTopology): Bilingual | undefined {
  const end = packetEnd(trace);
  if (!end) return undefined;
  const name = (id: string) => topology.nodes.find((node) => node.id === id)?.data.label ?? id;
  const routers = routersCrossed(trace, topology).map(name);
  const start = trace.hops[0]?.ttl;
  if (end.event !== 'deliver') {
    return {
      en: `${end.nodeLabel} dropped it.`,
      ja: `${end.nodeLabel} が捨てました。`,
    };
  }
  const from = name(trace.srcNodeId);
  const en = `It went ${[from, ...routers, end.nodeLabel].join(' → ')}. Each zone is a network of its own, so a packet changes zone only through a router, and each router took 1 off the TTL: it left with ${start} and arrived with ${end.ttl}.`;
  const ja = `${[from, ...routers, end.nodeLabel].join(' → ')} と進みました。区画はそれぞれ別のネットワークなので、区画を移るには必ずルータを通ります。ルータは TTL を 1 ずつ減らすので、${start} で出て ${end.ttl} で着きました。`;
  if (trace.srcNodeId !== 'internet' || end.nodeId !== 'client-1') return { en, ja };
  return {
    en: `${en} Nothing stopped it: FW stands for firewall, but no rule is set on FW-1 or FW-2 here, and a router without rules forwards whatever its route table matches. Dividing a network into zones does not block anything by itself.`,
    ja: `${ja} 途中で止めるものはありませんでした。FW はファイアウォールの略ですが、ここの FW-1 と FW-2 には規則を設定していません。規則のないルータは、経路表に合うものをすべて転送します。区画に分けただけでは、何も止まりません。`,
  };
}

/**
 * The zones on a phone: the DMZ across the top, Private up the left, Public
 * across the bottom, each firewall between two of them. No link is drawn
 * through a device it does not reach or through an address under a device.
 * One zone to a row drew three rows of zone boxes, so tall that the phone
 * fitted the routers' names at about 5px and folded every zone into one box.
 */
export const DMZ_PHONE_POSITIONS: PhonePositions = {
  'fw-1': { x: 0, y: 0 },
  'switch-dmz': { x: 125, y: 0 },
  'web-server': { x: 250, y: 0 },
  'switch-1': { x: 0, y: 124 },
  'fw-2': { x: 125, y: 124 },
  'client-1': { x: 0, y: 248 },
  'switch-pub': { x: 125, y: 248 },
  internet: { x: 250, y: 248 },
};
