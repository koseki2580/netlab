/**
 * REQ-742: a device that is off (a failed node) answers no ARP request. The
 * asker's question goes unanswered and the packet stops at the asker, as
 * RFC 826 has it: only a working device that holds the address replies. An
 * address learned before the device went off is still used, so that frame is
 * lost at the device. Both engines alike.
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import { EMPTY_FAILURE_STATE, type FailureState } from '../types/failure';
import type { PacketTrace } from '../types/simulation';
import type { RouterInterface } from '../types/routing';
import type { NetlabNode, NetworkTopology } from '../types/topology';
import { buildPing } from './buildPing';
import type { SimulationEnginePort } from './enginePort';
import { MainThreadEngine } from './worker/MainThreadEngine';
import type { SimulationWorkerEvent } from './worker/protocol';
import { WorkerEngine, type WorkerLike } from './worker/WorkerEngine';
import { SimulationWorkerRuntime } from './worker/worker-engine-impl';

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: id.startsWith('server') ? 'server' : 'client',
  position: { x: 0, y: 0 },
  data: {
    label: id,
    role: id.startsWith('server') ? 'server' : 'client',
    layerId: 'l7',
    ip,
    mac,
  },
});
const iface = (id: string, ipAddress: string, prefixLength: number, macAddress: string) =>
  ({ id, name: id, ipAddress, prefixLength, macAddress }) as RouterInterface;
const router = (
  id: string,
  interfaces: RouterInterface[],
  staticRoutes: { destination: string; nextHop: string }[],
): NetlabNode => ({
  id,
  type: 'router',
  position: { x: 0, y: 0 },
  data: { label: id.toUpperCase(), role: 'router', layerId: 'l3', interfaces, staticRoutes },
});

/** client — r1 — r2 — server, cabled directly. */
const chain = (): NetworkTopology =>
  enrichTopology({
    nodes: [
      host('client', '10.0.0.10', '02:00:00:00:00:10'),
      router(
        'r1',
        [
          iface('eth0', '10.0.0.1', 24, '02:00:00:00:01:00'),
          iface('eth1', '172.16.0.1', 30, '02:00:00:00:01:01'),
        ],
        [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: '172.16.0.2' },
        ],
      ),
      router(
        'r2',
        [
          iface('eth0', '172.16.0.2', 30, '02:00:00:00:02:00'),
          iface('eth1', '203.0.113.1', 24, '02:00:00:00:02:01'),
        ],
        [
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.16.0.1' },
        ],
      ),
      host('server', '203.0.113.10', '02:00:00:00:00:20'),
    ],
    edges: [
      { id: 'e1', source: 'client', target: 'r1', targetHandle: 'eth0' },
      { id: 'e2', source: 'r1', target: 'r2', sourceHandle: 'eth1', targetHandle: 'eth0' },
      { id: 'e3', source: 'r2', target: 'server', sourceHandle: 'eth1' },
    ],
    areas: [],
    routeTables: new Map(),
  });

/** client and server on one switch. */
const lan = (): NetworkTopology =>
  enrichTopology({
    nodes: [
      host('client', '10.0.0.10', '02:00:00:00:00:10'),
      {
        id: 'sw',
        type: 'switch',
        position: { x: 0, y: 0 },
        data: {
          label: 'sw',
          role: 'switch',
          layerId: 'l2',
          ports: [
            { id: 'p1', name: 'fa0/1', macAddress: '02:00:00:00:03:01' },
            { id: 'p2', name: 'fa0/2', macAddress: '02:00:00:00:03:02' },
          ],
        },
      },
      host('server', '10.0.0.20', '02:00:00:00:00:20'),
    ],
    edges: [
      { id: 'e1', source: 'client', target: 'sw', targetHandle: 'p1' },
      { id: 'e2', source: 'sw', target: 'server', sourceHandle: 'p2' },
    ],
    areas: [],
    routeTables: new Map(),
  });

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

const off = (...ids: string[]): FailureState => ({
  ...EMPTY_FAILURE_STATE,
  downNodeIds: new Set(ids),
});

/** Sends a ping from `from` to `to` under `failures`; the traces it made, the request's first. */
async function pingUnder(
  engine: SimulationEnginePort,
  topology: NetworkTopology,
  to: string,
  failures: FailureState,
): Promise<PacketTrace[]> {
  const before = engine.getState().traces.length;
  await engine.send(buildPing({ topology, from: 'client', to }), failures);
  return engine.getState().traces.slice(before);
}

const repliesFrom = (trace: PacketTrace, nodeId: string) =>
  trace.hops.filter((hop) => hop.event === 'arp-reply' && hop.nodeId === nodeId);
const last = (trace: PacketTrace) => trace.hops[trace.hops.length - 1];

describe.each(engines)(
  'TC-3762: a router that is off answers no ARP, on the %s engine',
  (_name, make) => {
    it('r1 asks for r2, which is off: no answer, r1 drops it and tells the client', async () => {
      const topology = chain();
      const engine = await make(topology);
      const [request] = await pingUnder(engine, topology, '203.0.113.10', off('r2'));
      engine.dispose();
      expect(request).toBeDefined();
      const asked = request!.hops.find((hop) => hop.event === 'arp-request' && hop.nodeId === 'r1');
      expect(asked?.arpFrame?.payload.targetIp).toBe('172.16.0.2');
      expect(repliesFrom(request!, 'r2')).toEqual([]);
      expect(request!.hops.some((hop) => hop.nodeId === 'r2')).toBe(false);
      expect(request!.status).toBe('dropped');
      expect(request!.hops.find((hop) => hop.event === 'drop')).toMatchObject({
        nodeId: 'r1',
        reason: 'arp-no-reply',
      });
      // r1 tells the client from its address on the client's side; it reaches the client.
      expect(last(request!)).toMatchObject({
        event: 'deliver',
        nodeId: 'client',
        srcIp: '10.0.0.1',
      });
    });
  },
);

describe.each(engines)(
  'TC-3763: a host that is off answers no ARP, on the %s engine',
  (_name, make) => {
    it('the client asks for the server on its switch, which is off: no answer, it stops at the client', async () => {
      const topology = lan();
      const engine = await make(topology);
      const [request] = await pingUnder(engine, topology, '10.0.0.20', off('server'));
      engine.dispose();
      expect(repliesFrom(request!, 'server')).toEqual([]);
      expect(last(request!)).toMatchObject({
        event: 'drop',
        nodeId: 'client',
        reason: 'arp-no-reply',
      });
    });
    it('the client asks for its gateway, cabled directly and off: no answer, it stops at the client', async () => {
      const topology = chain();
      const engine = await make(topology);
      const [request] = await pingUnder(engine, topology, '203.0.113.10', off('r1'));
      engine.dispose();
      const asked = request!.hops.find((hop) => hop.event === 'arp-request');
      expect(asked?.arpFrame?.payload.targetIp).toBe('10.0.0.1');
      expect(repliesFrom(request!, 'r1')).toEqual([]);
      expect(last(request!)).toMatchObject({
        event: 'drop',
        nodeId: 'client',
        reason: 'arp-no-reply',
      });
    });
  },
);

describe.each(engines)(
  'TC-3764: an answer learned before the device went off is still used, on the %s engine',
  (_name, make) => {
    it('r1 knows r2 from an earlier ping: it asks nothing, sends the frame, and it is lost at r2', async () => {
      const topology = chain();
      const engine = await make(topology);
      const [first] = await pingUnder(engine, topology, '203.0.113.10', EMPTY_FAILURE_STATE);
      const [second] = await pingUnder(engine, topology, '203.0.113.10', off('r2'));
      engine.dispose();
      expect(first!.status).toBe('delivered');
      expect(second!.hops.some((hop) => hop.event === 'arp-request')).toBe(false);
      expect(last(second!)).toMatchObject({ event: 'drop', nodeId: 'r2', reason: 'node-down' });
    });
  },
);
