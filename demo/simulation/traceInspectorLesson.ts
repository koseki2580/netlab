/**
 * The trace inspector's two questions (REQ-720), answered from the engine's
 * trace of the lesson's one packet: the TTL it has as it reaches the Server,
 * and whose MAC address is the source of the frame the Server gets.
 */
import type { Bilingual } from '../components/LessonChallenges';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

export const TTL_OPTIONS: readonly { id: string; label: Bilingual }[] = [64, 63, 62, 61].map(
  (ttl) => ({ id: String(ttl), label: { en: `TTL ${ttl}`, ja: `TTL ${ttl}` } }),
);

export const MAC_OPTIONS: readonly { id: string; label: Bilingual }[] = [
  {
    id: 'client',
    label: { en: 'The Client’s, as it sent it', ja: 'Client の MAC（送ったときのまま）' },
  },
  { id: 'r1', label: { en: 'R-1’s, the first router', ja: 'R-1 の MAC（最初のルータ）' } },
  { id: 'r3', label: { en: 'R-3’s, the last router', ja: 'R-3 の MAC（最後のルータ）' } },
];

const MAC_OWNERS: Readonly<Record<string, string>> = { 'router-1': 'r1', 'router-3': 'r3' };

/** The packet's own hops: not the ARP exchanges beside it. */
const packetHops = (trace: PacketTrace) =>
  trace.hops.filter(
    (hop) => hop.event === 'create' || hop.event === 'forward' || hop.event === 'deliver',
  );

const arrival = (trace: PacketTrace) => trace.hops.find((hop) => hop.event === 'deliver');

/** Which device has this MAC on one of its interfaces, or the Client that created the packet. */
function macOwner(trace: PacketTrace, topology: NetworkTopology, mac: string | undefined) {
  if (!mac) return undefined;
  const created = trace.hops.find((hop) => hop.event === 'create');
  if (created?.srcMac === mac) return { id: 'client', label: created.nodeLabel };
  const node = topology.nodes.find((candidate) =>
    candidate.data.interfaces?.some((iface) => iface.macAddress === mac),
  );
  if (!node) return undefined;
  return { id: MAC_OWNERS[node.id] ?? node.id, label: node.data.label };
}

export function traceAnswers(
  trace: PacketTrace | undefined,
  topology: NetworkTopology,
): { ttl: string | undefined; mac: string | undefined } {
  const last = trace ? arrival(trace) : undefined;
  if (!trace || !last) return { ttl: undefined, mac: undefined };
  return { ttl: String(last.ttl), mac: macOwner(trace, topology, last.srcMac)?.id };
}

export function traceWhy(
  trace: PacketTrace | undefined,
  topology: NetworkTopology,
): Bilingual | undefined {
  const last = trace ? arrival(trace) : undefined;
  if (!trace || !last) return undefined;
  // The TTL each device saw the packet arrive with; the Client's own hop is where it starts.
  // The Client's own hops (made, then sent) are where it starts, not a device it reached.
  const source = trace.hops.find((hop) => hop.event === 'create')?.nodeId;
  const reached = packetHops(trace).filter((hop) => hop.nodeId !== source);
  const en = reached.map((hop) => `${hop.nodeLabel} ${hop.ttl}`).join(', ');
  const ja = reached.map((hop) => `${hop.nodeLabel} ${hop.ttl}`).join('、');
  const routers = reached.length - 1;
  const owner = macOwner(trace, topology, last.srcMac)?.label ?? '?';
  const mac = last.srcMac ?? '?';
  return {
    en: `TTL as each device got it: ${en}. The ${routers} routers each took 1 off as they forwarded. The frame the Server got came from ${owner}, source MAC ${mac}: each router builds a new frame for the next link with its own MAC as the source. The IP addresses, ${last.srcIp} to ${last.dstIp}, stayed the same all the way.`,
    ja: `各機器に着いたときの TTL：${ja}。${routers} 台のルータが転送のたびに 1 ずつ減らしました。Server が受け取ったフレームは ${owner} から来たもので、送り元 MAC は ${mac} です。ルータは次のリンク用にフレームを作り直し、自分の MAC を送り元にします。IP アドレス（${last.srcIp} から ${last.dstIp}）は最後まで変わりません。`,
  };
}
