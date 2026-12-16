/**
 * The Step-by-Step lesson (REQ-650): R-1 has three rows that leave by three
 * different routers, so which row it uses decides where the packet goes. The
 * answer is read from the engine's decision at R-1.
 */
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetlabNode, NetworkTopology } from '../../src/types/topology';
import type { Bilingual } from '../components/LessonChallenges';

const CLIENT_IP = '10.0.0.10';

/** R-1's rows for networks it is not connected to, in the order its table lists them. */
export const STEP_ROUTES = [
  { id: 'default', destination: '0.0.0.0/0', nextHop: '172.16.2.2', router: 'R-2' },
  { id: 'p24', destination: '203.0.113.0/24', nextHop: '172.16.3.2', router: 'R-3' },
  { id: 'p25', destination: '203.0.113.128/25', nextHop: '172.16.4.2', router: 'R-4' },
] as const;

export const STEP_DESTINATIONS = [
  { ip: '203.0.113.10', nodeId: 'host-b', label: 'Server B' },
  { ip: '203.0.113.200', nodeId: 'host-c', label: 'Server C' },
  { ip: '198.51.100.10', nodeId: 'host-a', label: 'Server A' },
] as const;

const iface = (id: string, ipAddress: string, prefixLength: number, mac: string) => ({
  id,
  name: id,
  ipAddress,
  prefixLength,
  macAddress: `00:00:00:${mac}`,
});

const host = (id: string, label: string, ip: string, x: number, y: number): NetlabNode => ({
  id,
  type: 'server',
  position: { x, y },
  data: { label, role: 'server', layerId: 'l7', ip },
});

const edgeRouter = (
  n: 2 | 3 | 4,
  x: number,
  y: number,
  lan: { ip: string; prefix: number; net: string },
): NetlabNode => ({
  id: `router-${n}`,
  type: 'router',
  position: { x, y },
  data: {
    label: `R-${n}`,
    role: 'router',
    layerId: 'l3',
    interfaces: [
      iface('eth0', `172.16.${n}.2`, 30, `0${n}:00:00`),
      iface('eth1', lan.ip, lan.prefix, `0${n}:00:01`),
    ],
    staticRoutes: [
      { destination: `172.16.${n}.0/30`, nextHop: 'direct' },
      { destination: lan.net, nextHop: 'direct' },
      { destination: '10.0.0.0/24', nextHop: `172.16.${n}.1` },
    ],
  },
});

export const STEP_LESSON_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 0, y: 160 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: CLIENT_IP },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 200, y: 160 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          iface('eth0', '10.0.0.1', 24, '01:00:00'),
          iface('eth2', '172.16.2.1', 30, '01:00:02'),
          iface('eth3', '172.16.3.1', 30, '01:00:03'),
          iface('eth4', '172.16.4.1', 30, '01:00:04'),
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.2.0/30', nextHop: 'direct' },
          { destination: '172.16.3.0/30', nextHop: 'direct' },
          { destination: '172.16.4.0/30', nextHop: 'direct' },
          ...STEP_ROUTES.map(({ destination, nextHop }) => ({ destination, nextHop })),
        ],
      },
    },
    edgeRouter(2, 200, 0, { ip: '198.51.100.1', prefix: 24, net: '198.51.100.0/24' }),
    edgeRouter(3, 400, 160, { ip: '203.0.113.1', prefix: 25, net: '203.0.113.0/25' }),
    edgeRouter(4, 200, 320, { ip: '203.0.113.129', prefix: 25, net: '203.0.113.128/25' }),
    host('host-a', 'Server A', '198.51.100.10', 400, 0),
    host('host-b', 'Server B', '203.0.113.10', 600, 160),
    host('host-c', 'Server C', '203.0.113.200', 400, 320),
  ],
  edges: [
    { id: 'e-c1', source: 'client-1', target: 'router-1' },
    { id: 'e-12', source: 'router-1', target: 'router-2' },
    { id: 'e-13', source: 'router-1', target: 'router-3' },
    { id: 'e-14', source: 'router-1', target: 'router-4' },
    { id: 'e-2a', source: 'router-2', target: 'host-a' },
    { id: 'e-3b', source: 'router-3', target: 'host-b' },
    { id: 'e-4c', source: 'router-4', target: 'host-c' },
  ],
  areas: [],
  routeTables: new Map(),
};

/** On a phone: R-1 in the middle, every link between neighbours in a 3 by 3 grid. */
export const STEP_PHONE_POSITIONS = {
  'host-a': { x: 0, y: 0 },
  'router-2': { x: 125, y: 0 },
  'host-b': { x: 250, y: 0 },
  'client-1': { x: 0, y: 105 },
  'router-1': { x: 125, y: 105 },
  'router-3': { x: 250, y: 105 },
  'router-4': { x: 125, y: 210 },
  'host-c': { x: 250, y: 210 },
};

let sequence = 0;

/** One ping from the Client, as the page's send button makes it. */
export function stepPacket(dstIp: string): InFlightPacket {
  sequence += 1;
  return {
    id: `step-${Date.now()}-${sequence}`,
    srcNodeId: 'client-1',
    dstNodeId: STEP_DESTINATIONS.find((d) => d.ip === dstIp)?.nodeId ?? '',
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp: CLIENT_IP,
        dstIp,
        ttl: 64,
        protocol: 1,
        payload: {
          layer: 'L4',
          type: 8,
          code: 0,
          checksum: 0,
          identifier: 1,
          sequenceNumber: sequence,
        },
      },
    },
    currentDeviceId: 'client-1',
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

export interface R1Decision {
  readonly id: string;
  readonly row: string;
  readonly router: string;
  readonly nextHop: string;
  /** Every row that matches, longest prefix first. */
  readonly matches: readonly string[];
  /** The hop on which R-1 decided. */
  readonly step: number;
}

/** What R-1 did with the packet, as the engine recorded it. */
export function r1Decision(trace: PacketTrace): R1Decision | null {
  const hop = trace.hops.find((h) => h.nodeId === 'router-1' && h.routingDecision?.winner);
  const decision = hop?.routingDecision;
  const route = STEP_ROUTES.find((r) => r.destination === decision?.winner?.destination);
  if (!hop || !decision || !route) return null;
  return {
    id: route.id,
    row: route.destination,
    router: route.router,
    nextHop: decision.winner!.nextHop,
    matches: decision.candidates.filter((c) => c.matched).map((c) => c.destination),
    step: hop.step,
  };
}

export function stepWhy(dstIp: string, decision: R1Decision): Bilingual {
  const { matches, row, router, nextHop } = decision;
  if (matches.length === 1) {
    return {
      en: `${dstIp} is in neither 203.0.113.0/24 nor 203.0.113.128/25. Only ${row} matches: it has 0 bits to compare, so it matches every address and is used when nothing longer does. R-1 sends the packet to ${router} (${nextHop}).`,
      ja: `${dstIp} は 203.0.113.0/24 にも 203.0.113.128/25 にも入りません。一致するのは ${row} だけです。比べるビットが 0 個なのでどのアドレスにも一致し、もっと長い行が一致しないときに使われます。R-1 はパケットを ${router}（${nextHop}）へ送ります。`,
    };
  }
  return {
    en: `${matches.length} rows match ${dstIp}: ${matches.join(', ')}. The longest prefix, ${row}, says most about the address, so R-1 uses that row and sends the packet to ${router} (${nextHop}). The order of the rows does not matter.`,
    ja: `${dstIp} に一致する行は ${matches.length} つあります（${matches.join('、')}）。いちばん長いプレフィックスの ${row} がアドレスを最も細かく指定しているので、R-1 はその行を使い、パケットを ${router}（${nextHop}）へ送ります。行の並び順は関係ありません。`,
  };
}
