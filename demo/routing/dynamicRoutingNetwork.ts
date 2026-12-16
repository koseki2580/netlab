/**
 * The Dynamic Routing lesson's network: C1 — R1 — {R2 | R3} — R4 — C2, run by
 * one protocol at a time. Everything the lesson lets a learner change is in
 * `LessonSetup`, so a question, a free experiment and a test build it alike.
 */
import type { BgpNeighborConfig, OspfAreaConfig, RouterInterface } from '../../src/types/routing';
import type { NetlabEdge, NetlabNode, NetworkTopology } from '../../src/types/topology';

export type DynamicProtocol = 'rip' | 'ospf' | 'bgp';

/** What R1 sets on BGP routes from R3 until the learner changes it. */
export const START_R3_LOCAL_PREF = 100;

const GBIT = 1_000_000_000;
const MBIT = 1_000_000;

export interface LessonSetup {
  readonly protocol: DynamicProtocol;
  /** RIP: a direct 1 Mbit/s link between R1 and R4. */
  readonly directLink?: boolean;
  /** R1's OSPF cost toward R2 (OSPF, and BGP inside one AS); 1 unless set. */
  readonly r1CostTowardR2?: number;
  /** BGP: the LOCAL_PREF R1 gives routes from R3. */
  readonly r3LocalPref?: number;
  /** BGP: R1, R2 and R3 are one AS that runs OSPF, instead of one AS each. */
  readonly oneAs?: boolean;
  /** Links that have failed, by id. */
  readonly down?: readonly string[];
}

/** C2's network, the destination every question is about. */
export const C2_NETWORK = '10.4.0.0/24';

function makeIface(id: string, ipAddress: string, prefixLength = 30): RouterInterface {
  return {
    id,
    name: id,
    ipAddress,
    prefixLength,
    macAddress: `00:00:00:${id.replace(/[^0-9]/g, '').padStart(2, '0')}:00:00`,
  };
}

function makeNeighbor(
  address: string,
  remoteAs: number,
  overrides: Partial<BgpNeighborConfig> = {},
): BgpNeighborConfig {
  return {
    address,
    remoteAs,
    ...overrides,
  };
}

function makeArea(networks: string[], cost?: number): OspfAreaConfig {
  return {
    areaId: '0.0.0.0',
    networks,
    ...(cost !== undefined ? { cost } : {}),
  };
}

/** Every router network RIP and OSPF run on, by router. */
const NETWORKS: Readonly<Record<string, readonly string[]>> = {
  r1: ['10.1.0.0/24', '10.0.12.0/30', '10.0.13.0/30'],
  r2: ['10.0.12.0/30', '10.0.24.0/30'],
  r3: ['10.0.13.0/30', '10.0.34.0/30'],
  r4: ['10.0.24.0/30', '10.0.34.0/30', C2_NETWORK],
};
const DIRECT_NETWORK = '10.0.14.0/30';

function ospfAreas(routerId: string, r1CostTowardR2: number): OspfAreaConfig[] {
  return routerId === 'r1'
    ? [
        makeArea(['10.1.0.0/24']),
        makeArea(['10.0.12.0/30'], r1CostTowardR2),
        makeArea(['10.0.13.0/30'], 3),
      ]
    : [makeArea([...(NETWORKS[routerId] ?? [])], 1)];
}

/** One AS each: R1 65001, R2 65002, R3 65003, R4 65004. */
function fourAsConfig(routerId: string, r3LocalPref: number) {
  const networks = routerId === 'r1' ? ['10.1.0.0/24'] : routerId === 'r4' ? [C2_NETWORK] : [];
  const neighbors: Record<string, BgpNeighborConfig[]> = {
    r1: [
      makeNeighbor('10.0.12.2', 65002, { localPref: 200 }),
      makeNeighbor('10.0.13.2', 65003, { localPref: r3LocalPref }),
    ],
    r2: [makeNeighbor('10.0.12.1', 65001), makeNeighbor('10.0.24.2', 65004)],
    r3: [makeNeighbor('10.0.13.1', 65001), makeNeighbor('10.0.34.2', 65004)],
    r4: [makeNeighbor('10.0.24.1', 65002), makeNeighbor('10.0.34.1', 65003)],
  };
  return { localAs: 65000 + Number(routerId.slice(1)), networks, neighbors: neighbors[routerId]! };
}

/** R1, R2 and R3 in AS 65001, iBGP between R1 and each exit; R4 in AS 65004. */
function oneAsConfig(routerId: string) {
  const networks = routerId === 'r1' ? ['10.1.0.0/24'] : routerId === 'r4' ? [C2_NETWORK] : [];
  const neighbors: Record<string, BgpNeighborConfig[]> = {
    r1: [makeNeighbor('10.0.12.2', 65001), makeNeighbor('10.0.13.2', 65001)],
    r2: [makeNeighbor('10.0.12.1', 65001), makeNeighbor('10.0.24.2', 65004)],
    r3: [makeNeighbor('10.0.13.1', 65001), makeNeighbor('10.0.34.2', 65004)],
    r4: [makeNeighbor('10.0.24.1', 65001), makeNeighbor('10.0.34.1', 65001)],
  };
  return { localAs: routerId === 'r4' ? 65004 : 65001, networks, neighbors: neighbors[routerId]! };
}

function protocolConfig(routerId: string, setup: LessonSetup): Partial<NetlabNode['data']> {
  const digit = routerId.slice(1);
  const ospfConfig = {
    routerId: `1.1.1.${digit}`,
    areas: ospfAreas(routerId, setup.r1CostTowardR2 ?? 1),
  };
  switch (setup.protocol) {
    case 'rip': {
      const onDirectLink = setup.directLink && (routerId === 'r1' || routerId === 'r4');
      return {
        ripConfig: {
          version: 2,
          networks: [...(NETWORKS[routerId] ?? []), ...(onDirectLink ? [DIRECT_NETWORK] : [])],
        },
      };
    }
    case 'ospf':
      return { ospfConfig };
    case 'bgp':
      return {
        bgpConfig: {
          routerId: `${digit}.${digit}.${digit}.${digit}`,
          ...(setup.oneAs
            ? oneAsConfig(routerId)
            : fourAsConfig(routerId, setup.r3LocalPref ?? START_R3_LOCAL_PREF)),
        },
        // OSPF stays inside the AS: R4, in another one, does not run it.
        ...(setup.oneAs && routerId !== 'r4' ? { ospfConfig } : {}),
      };
  }
}

function routers(setup: LessonSetup): NetlabNode[] {
  const direct = setup.protocol === 'rip' && setup.directLink === true;
  const places: readonly [string, number, number, RouterInterface[]][] = [
    [
      'r1',
      160,
      200,
      [
        makeIface('lan1', '10.1.0.1', 24),
        makeIface('to-r2', '10.0.12.1'),
        makeIface('to-r3', '10.0.13.1'),
        ...(direct ? [makeIface('to-r4', '10.0.14.1')] : []),
      ],
    ],
    ['r2', 340, 50, [makeIface('to-r1', '10.0.12.2'), makeIface('to-r4', '10.0.24.1')]],
    ['r3', 340, 350, [makeIface('to-r1', '10.0.13.2'), makeIface('to-r4', '10.0.34.1')]],
    [
      'r4',
      520,
      200,
      [
        makeIface('to-r2', '10.0.24.2'),
        makeIface('to-r3', '10.0.34.2'),
        ...(direct ? [makeIface('to-r1', '10.0.14.2')] : []),
        makeIface('lan4', '10.4.0.1', 24),
      ],
    ],
  ];
  return places.map(([id, x, y, interfaces]) => ({
    id,
    type: 'router',
    position: { x, y },
    data: {
      label: id.toUpperCase(),
      role: 'router',
      layerId: 'l3',
      interfaces,
      ...protocolConfig(id, setup),
    },
  }));
}

/**
 * A link between two routers, its id naming them left to right. `from` is the
 * end the canvas starts drawing at: it goes along that device's row first, so
 * R2's and R3's links start from them and each has a line of its own.
 */
function routerLink(
  [from, to]: readonly [string, string],
  setup: LessonSetup,
  bandwidthBps: number,
): NetlabEdge {
  const id = `e-${[from, to].sort().join('-')}`;
  return {
    id,
    source: from,
    target: to,
    sourceHandle: `to-${to}`,
    targetHandle: `to-${from}`,
    type: 'smoothstep',
    data: {
      ...(setup.down?.includes(id) ? { state: 'down' as const } : {}),
      // Speeds matter to the RIP questions only.
      ...(setup.protocol === 'rip' ? { link: { bandwidthBps } } : {}),
    },
  };
}

function client(id: string, x: number, ip: string): NetlabNode {
  return {
    id,
    type: 'client',
    position: { x, y: 200 },
    data: { label: id.toUpperCase(), role: 'client', layerId: 'l7', ip },
  };
}

/** The lesson's network as `setup` has it. */
export function buildDynamicRoutingTopology(setup: LessonSetup): NetworkTopology {
  const direct = setup.protocol === 'rip' && setup.directLink === true;
  return {
    nodes: [client('c1', 0, '10.1.0.10'), ...routers(setup), client('c2', 680, '10.4.0.10')],
    edges: [
      { id: 'e-c1-r1', source: 'c1', target: 'r1', targetHandle: 'lan1', type: 'smoothstep' },
      routerLink(['r2', 'r1'], setup, GBIT),
      routerLink(['r3', 'r1'], setup, GBIT),
      ...(direct ? [routerLink(['r1', 'r4'], setup, MBIT)] : []),
      routerLink(['r2', 'r4'], setup, GBIT),
      routerLink(['r3', 'r4'], setup, GBIT),
      { id: 'e-r4-c2', source: 'r4', target: 'c2', sourceHandle: 'lan4', type: 'smoothstep' },
    ],
    areas: [],
    routeTables: new Map(),
  };
}
