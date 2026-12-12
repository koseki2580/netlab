/**
 * REQ-606, REQ-607: an ARP exchange through VLAN switches teaches them both ends
 * in the right VLAN, so the request is copied within its VLAN only (trunks
 * included) and the frames after it go out of one port each (802.1D learning,
 * 802.1Q VLAN classification).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import { SwitchForwarder } from '../layers/l2-datalink/SwitchForwarder';
import { RouterForwarder } from '../layers/l3-network/RouterForwarder';
import { layerRegistry } from '../registry/LayerRegistry';
import type { PacketHop, PacketTrace } from '../types/simulation';
import type { NetlabEdge, NetlabNode, NetworkTopology, SwitchPort } from '../types/topology';
import { SimulationEngine } from './SimulationEngine';

beforeAll(() => {
  layerRegistry.register({
    layerId: 'l3',
    nodeTypes: {},
    forwarder: (nodeId, topology) => new RouterForwarder(nodeId, topology),
  });
  layerRegistry.register({
    layerId: 'l2',
    nodeTypes: {},
    forwarder: (nodeId, topology) => new SwitchForwarder(nodeId, topology),
  });
});

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: 'client',
  position: { x: 0, y: 0 },
  data: { label: id, role: 'client', layerId: 'l7', ip, mac },
});
const access = (id: string, vlan: number): SwitchPort => ({
  id,
  name: id,
  macAddress: `02:00:00:10:00:${id.replace(/\D/g, '').padStart(2, '0')}`,
  vlanMode: 'access',
  accessVlan: vlan,
});
const trunk = (id: string, nativeVlan = 1): SwitchPort => ({
  id,
  name: id,
  macAddress: `02:00:00:10:00:${id.replace(/\D/g, '').padStart(2, '0')}`,
  vlanMode: 'trunk',
  trunkAllowedVlans: [10, 20],
  nativeVlan,
});
const switchNode = (id: string, ports: SwitchPort[]): NetlabNode => ({
  id,
  type: 'switch',
  position: { x: 0, y: 0 },
  data: { label: id, role: 'switch', layerId: 'l2', ports },
});
/** R1 on a stick: eth0.10 and eth0.20, or (native) VLAN 10 untagged on eth0 itself. */
const router = (native = false): NetlabNode => ({
  id: 'r1',
  type: 'router',
  position: { x: 0, y: 0 },
  data: {
    label: 'R1',
    role: 'router',
    layerId: 'l3',
    interfaces: [
      {
        id: 'eth0',
        name: 'eth0',
        ipAddress: native ? '10.0.10.1' : '192.0.2.1',
        prefixLength: 24,
        macAddress: '00:00:00:01:00:00',
        subInterfaces: [
          ...(native
            ? []
            : [
                {
                  id: 'eth0.10',
                  parentInterfaceId: 'eth0',
                  vlanId: 10,
                  ipAddress: '10.0.10.1',
                  prefixLength: 24,
                },
              ]),
          {
            id: 'eth0.20',
            parentInterfaceId: 'eth0',
            vlanId: 20,
            ipAddress: '10.0.20.1',
            prefixLength: 24,
          },
        ],
      },
    ],
    staticRoutes: [
      { destination: '10.0.10.0/24', nextHop: 'direct' },
      { destination: '10.0.20.0/24', nextHop: 'direct' },
    ],
  },
});
const link = (id: string, a: string, b: string, aPort?: string, bPort?: string): NetlabEdge => ({
  id,
  source: a,
  target: b,
  ...(aPort ? { sourceHandle: aPort } : {}),
  ...(bPort ? { targetHandle: bPort } : {}),
});
const topologyOf = (nodes: NetlabNode[], edges: NetlabEdge[]): NetworkTopology => ({
  nodes,
  edges,
  areas: [],
  routeTables: new Map(),
});

const A1 = () => host('a1', '10.0.10.11', '02:00:00:00:10:11');
const A2 = () => host('a2', '10.0.10.12', '02:00:00:00:10:12');
const B1 = () => host('b1', '10.0.20.21', '02:00:00:00:20:21');
const B2 = () => host('b2', '10.0.20.22', '02:00:00:00:20:22');

/** The VLAN lesson's network (demo/networking/VlanDemo.tsx): one switch, R1 on its trunk. */
function vlanLesson(native = false): NetworkTopology {
  return topologyOf(
    [
      A1(),
      A2(),
      B1(),
      B2(),
      switchNode('sw1', [
        access('p1', 10),
        access('p2', 10),
        access('p3', 20),
        access('p4', 20),
        trunk('p24', native ? 10 : 1),
      ]),
      router(native),
    ],
    [
      link('e-a1', 'a1', 'sw1', undefined, 'p1'),
      link('e-a2', 'a2', 'sw1', undefined, 'p2'),
      link('e-b1', 'b1', 'sw1', undefined, 'p3'),
      link('e-b2', 'b2', 'sw1', undefined, 'p4'),
      link('e-trunk', 'sw1', 'r1', 'p24', 'eth0'),
    ],
  );
}

/** Two switches joined by a trunk; R1 hangs off the second. */
function twoSwitches(): NetworkTopology {
  return topologyOf(
    [
      A1(),
      B1(),
      host('a3', '10.0.10.13', '02:00:00:00:10:13'),
      host('b3', '10.0.20.23', '02:00:00:00:20:23'),
      switchNode('sw1', [access('p1', 10), access('p3', 20), trunk('p24')]),
      switchNode('sw2', [access('p1', 10), access('p3', 20), trunk('p23'), trunk('p24')]),
      router(),
    ],
    [
      link('e-a1', 'a1', 'sw1', undefined, 'p1'),
      link('e-b1', 'b1', 'sw1', undefined, 'p3'),
      link('e-a3', 'a3', 'sw2', undefined, 'p1'),
      link('e-b3', 'b3', 'sw2', undefined, 'p3'),
      link('e-sw', 'sw1', 'sw2', 'p24', 'p24'),
      link('e-trunk', 'sw2', 'r1', 'p23', 'eth0'),
    ],
  );
}

/** The topology as the app's engine gets it (route tables built from the config). */
const engineOn = (topology: NetworkTopology) =>
  new SimulationEngine(enrichTopology(topology), new HookEngine(), { useMainThread: true });
const copiesOf = (hop: PacketHop | undefined) =>
  (hop?.flood?.copies ?? []).map((copy) => [copy.toNodeId, copy.outcome]);
const arpRequestBy = (trace: PacketTrace, nodeId: string) =>
  trace.hops.find((hop) => hop.event === 'arp-request' && hop.nodeId === nodeId);
/** Each switch hop of the packet itself: where it went, its tag, and its copies. */
const switchHops = (trace: PacketTrace) =>
  trace.hops
    .filter((hop) => hop.event === 'forward' && hop.nodeId.startsWith('sw'))
    .map((hop) => [hop.nodeId, hop.toNodeId, hop.vlanTag ?? null, copiesOf(hop)]);

describe('an ARP exchange teaches VLAN switches both ends (REQ-606, REQ-607)', () => {
  it("TC-3450: A1's question reaches A2 only, R1's reaches B2 only", async () => {
    const trace = await engineOn(vlanLesson()).ping('a1', '10.0.20.21');
    expect(trace.status).toBe('delivered');
    expect(copiesOf(arpRequestBy(trace, 'a1'))).toEqual([['a2', 'discarded']]);
    expect(copiesOf(arpRequestBy(trace, 'r1'))).toEqual([['b2', 'discarded']]);
  });

  it('TC-3451: once learned, SW1 → R1 and SW1 → B1 leave by one port; a second ping copies nothing', async () => {
    const engine = engineOn(vlanLesson());
    const first = await engine.ping('a1', '10.0.20.21');
    expect(switchHops(first)).toEqual([
      ['sw1', 'r1', 10, []],
      ['sw1', 'b1', null, []],
      ['sw1', 'r1', 20, []],
      ['sw1', 'a1', null, []],
    ]);
    const second = await engine.ping('a1', '10.0.20.21');
    expect(second.status).toBe('delivered');
    expect(second.hops.filter((hop) => hop.flood !== undefined)).toEqual([]);
  });

  it("TC-3452: in one VLAN, A1's question crosses the trunk to R1 and no VLAN-20 host", async () => {
    const trace = await engineOn(vlanLesson()).ping('a1', '10.0.10.12');
    expect(trace.status).toBe('delivered');
    expect(copiesOf(arpRequestBy(trace, 'a1'))).toEqual([['r1', 'discarded']]);
    expect(switchHops(trace).map((hop) => hop[3])).toEqual([[], []]);
  });

  it('TC-3453: across two switches the question is copied over the trunk within its VLAN', async () => {
    const trace = await engineOn(twoSwitches()).ping('a1', '10.0.20.21');
    expect(trace.status).toBe('delivered');
    expect(copiesOf(arpRequestBy(trace, 'a1'))).toEqual([
      ['sw2', 'flooded'],
      ['a3', 'discarded'],
    ]);
    // SW1 has one other VLAN-20 port, B1's: it sends R1's question there only.
    expect(copiesOf(arpRequestBy(trace, 'r1'))).toEqual([
      ['sw1', 'forwarded'],
      ['b3', 'discarded'],
    ]);
    expect(switchHops(trace).every((hop) => (hop[3] as unknown[]).length === 0)).toBe(true);
  });

  it("TC-3454: with R1 on the trunk's native VLAN, SW1 → R1 is untagged and copies nothing", async () => {
    const trace = await engineOn(vlanLesson(true)).ping('a1', '10.0.20.21');
    expect(trace.status).toBe('delivered');
    expect(copiesOf(arpRequestBy(trace, 'a1'))).toEqual([['a2', 'discarded']]);
    expect(switchHops(trace)[0]).toEqual(['sw1', 'r1', null, []]);
    expect(switchHops(trace).every((hop) => (hop[3] as unknown[]).length === 0)).toBe(true);
  });
});
