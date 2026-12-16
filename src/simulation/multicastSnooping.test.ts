/**
 * REQ-635: a switch's IGMP snooping table is what the IGMP messages that
 * crossed it taught it (RFC 4541 §2.1), read the way the node panel reads it.
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import { IgmpProcessor } from '../layers/l3-network/IgmpProcessor';
import type { InFlightPacket } from '../types/packets';
import type { NetlabEdge, NetlabNode, NetworkTopology } from '../types/topology';
import type { SimulationEnginePort } from './enginePort';
import { ForwardingPipeline } from './ForwardingPipeline';
import { ServiceOrchestrator } from './ServiceOrchestrator';
import { TraceRecorder } from './TraceRecorder';
import { MainThreadEngine } from './worker/MainThreadEngine';
import type { SimulationWorkerEvent } from './worker/protocol';
import { WorkerEngine, type WorkerLike } from './worker/WorkerEngine';
import { SimulationWorkerRuntime } from './worker/worker-engine-impl';

const GROUP = '224.1.2.3';
const GROUP_MAC = '01:00:5e:01:02:03';
const IP = { a: '10.0.10.11', b: '10.0.10.12', c: '10.0.10.13' } as const;
const MAC = {
  a: '02:00:00:00:10:11',
  b: '02:00:00:00:10:12',
  c: '02:00:00:00:10:13',
} as const;
type Host = keyof typeof IP;

const host = (id: Host): NetlabNode => ({
  id,
  type: 'client',
  position: { x: 0, y: 0 },
  data: { label: id, role: 'client', layerId: 'l7', ip: IP[id], mac: MAC[id] },
});
const vlan10Switch = (id: string, ports: number): NetlabNode => ({
  id,
  type: 'switch',
  position: { x: 0, y: 0 },
  data: {
    label: id,
    role: 'switch',
    layerId: 'l2',
    ports: Array.from({ length: ports }, (_, index) => ({
      id: `p${index + 1}`,
      name: `fa0/${index + 1}`,
      macAddress: `02:00:00:99:${id.length}0:0${index + 1}`,
      vlanMode: 'access' as const,
      accessVlan: 10,
    })),
  },
});
const router: NetlabNode = {
  id: 'r1',
  type: 'router',
  position: { x: 0, y: 0 },
  data: {
    label: 'r1',
    role: 'router',
    layerId: 'l3',
    interfaces: [
      {
        id: 'eth0',
        name: 'eth0',
        ipAddress: '10.0.10.1',
        prefixLength: 24,
        macAddress: '02:00:00:00:10:01',
      },
    ],
  },
};
const link = (id: string, from: string, to: string, fromPort?: string, toPort?: string) =>
  ({
    id,
    source: from,
    target: to,
    ...(fromPort ? { sourceHandle: fromPort } : {}),
    ...(toPort ? { targetHandle: toPort } : {}),
  }) as NetlabEdge;
const net = (nodes: NetlabNode[], edges: NetlabEdge[]): NetworkTopology =>
  enrichTopology({ nodes, edges, areas: [], routeTables: new Map() });

/** a, b and c on sw1's p1, p2, p3; r1 on p4. */
const lan = () =>
  net(
    [host('a'), host('b'), host('c'), vlan10Switch('sw1', 4), router],
    [
      link('e-a', 'a', 'sw1', undefined, 'p1'),
      link('e-b', 'b', 'sw1', undefined, 'p2'),
      link('e-c', 'c', 'sw1', undefined, 'p3'),
      link('e-r', 'r1', 'sw1', 'eth0', 'p4'),
    ],
  );
/** a and b on sw22, which is sw1's p1; c on sw1's p2. */
const twoSwitches = () =>
  net(
    [host('a'), host('b'), host('c'), vlan10Switch('sw1', 2), vlan10Switch('sw22', 3)],
    [
      link('e-a', 'a', 'sw22', undefined, 'p1'),
      link('e-b', 'b', 'sw22', undefined, 'p2'),
      link('e-up', 'sw22', 'sw1', 'p3', 'p1'),
      link('e-c', 'c', 'sw1', undefined, 'p2'),
    ],
  );

const igmp = (from: Host, to: string, join: boolean): InFlightPacket => ({
  ...(join
    ? IgmpProcessor.buildMembershipReport(IP[from], MAC[from], GROUP)
    : IgmpProcessor.buildLeaveGroup(IP[from], MAC[from], GROUP)),
  id: `igmp-${from}-${join ? 'join' : 'leave'}`,
  srcNodeId: from,
  dstNodeId: to,
  currentDeviceId: from,
});
const datagram = (from: Host, to: string): InFlightPacket => ({
  id: `data-${to}`,
  srcNodeId: from,
  dstNodeId: to,
  currentDeviceId: from,
  ingressPortId: '',
  path: [],
  timestamp: 0,
  frame: {
    layer: 'L2',
    srcMac: MAC[from],
    dstMac: GROUP_MAC,
    etherType: 0x0800,
    payload: {
      layer: 'L3',
      srcIp: IP[from],
      dstIp: GROUP,
      ttl: 64,
      protocol: 17,
      payload: {
        layer: 'L4',
        srcPort: 5000,
        dstPort: 7000,
        payload: { layer: 'raw', data: 'x' },
      },
    },
  },
});

/** The worker runtime in this thread, message by message. */
class RuntimeBackedWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  private readonly runtime = new SimulationWorkerRuntime((event) => {
    this.onmessage?.({ data: event } as MessageEvent<SimulationWorkerEvent>);
  });
  postMessage(message: unknown): void {
    void this.runtime.handle(message);
  }
  terminate(): void {
    return undefined;
  }
}

const engines: [string, (topology: NetworkTopology) => Promise<SimulationEnginePort>][] = [
  ['main-thread', async (topology) => new MainThreadEngine(topology, new HookEngine())],
  [
    'worker',
    async (topology) => {
      const engine = new WorkerEngine(topology, new HookEngine(), {
        createWorker: () => new RuntimeBackedWorker(),
        timeoutMs: 2000,
      });
      await engine.ready();
      return engine;
    },
  ],
];

describe.each(engines)('TC-3520: the %s engine', (_name, make) => {
  it('lists the ports Reports came in on, in their VLAN, and takes a leaver’s port out', async () => {
    const engine = await make(lan());
    expect(engine.getMulticastTableSnapshot('sw1')).toEqual([]);
    await engine.send(igmp('a', 'c', true));
    await engine.send(igmp('b', 'c', true));
    expect(engine.getMulticastTableSnapshot('sw1')).toEqual([
      { vlanId: 10, multicastMac: GROUP_MAC, ports: ['p1', 'p2'] },
    ]);
    await engine.send(igmp('a', 'c', false));
    expect(engine.getMulticastTableSnapshot('sw1')).toEqual([
      { vlanId: 10, multicastMac: GROUP_MAC, ports: ['p2'] },
    ]);
    await engine.send(igmp('b', 'c', false));
    expect(engine.getMulticastTableSnapshot('sw1')).toEqual([]);
    engine.dispose();
  });
});

describe('TC-3521: a port with more than one listener behind it', () => {
  it('stays until the last host that reported the group has left; a static entry stays', async () => {
    const engine = new MainThreadEngine(twoSwitches(), new HookEngine());
    const ports = () => engine.getMulticastTableSnapshot('sw1').flatMap((row) => row.ports);
    await engine.send(igmp('a', 'c', true));
    await engine.send(igmp('b', 'c', true));
    expect(ports()).toEqual(['p1']);
    await engine.send(igmp('a', 'c', false));
    expect(ports()).toEqual(['p1']);
    await engine.send(igmp('b', 'c', false));
    expect(ports()).toEqual([]);

    engine.addMulticastMembership('sw1', 10, GROUP_MAC, 'p1');
    await engine.send(igmp('a', 'c', true));
    await engine.send(igmp('a', 'c', false));
    expect(ports()).toEqual(['p1']);
    engine.removeMulticastMembership('sw1', 10, GROUP_MAC, 'p1');
    expect(ports()).toEqual([]);
  });
});

describe('TC-3522: what a learned table does, and what does not teach it', () => {
  it('a probe leaves no entry behind', async () => {
    const topology = lan();
    const hooks = new HookEngine();
    const services = new ServiceOrchestrator(topology, hooks);
    const pipeline = new ForwardingPipeline(topology, hooks, new TraceRecorder(), services);
    const table = () => services.processors.getMulticastTableSnapshot('sw1');
    await pipeline.precompute(igmp('a', 'c', true), undefined, { probe: true });
    expect(table()).toEqual([]);
    await pipeline.precompute(igmp('a', 'c', true));
    expect(table()).toHaveLength(1);
  });

  it('a group datagram leaves by the member port and the router port, not by the others', async () => {
    const engine = new MainThreadEngine(lan(), new HookEngine());
    const outOfSwitch = async (to: string) => {
      const trace = await engine.precompute(datagram('c', to));
      return trace.hops.find((hop) => hop.nodeId === 'sw1')?.event;
    };
    expect(await outOfSwitch('b')).toBe('forward');
    await engine.send(igmp('a', 'c', true));
    expect(await outOfSwitch('a')).toBe('forward');
    expect(await outOfSwitch('r1')).toBe('forward');
    expect(await outOfSwitch('b')).toBe('drop');
  });
});
