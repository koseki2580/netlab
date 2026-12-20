/**
 * REQ-799: a frame bound for a device joined by several up links of one LACP
 * channel leaves on the member the channel's hash picks for its flow
 * (`PortChannel.selectMember` of the flow's addresses, protocol and ports),
 * from a host and from a switch alike. A MAC the switch learned on one member
 * does not pin a flow to that member, and a flooded frame goes out of one
 * member of the channel, not every member. Both engines alike.
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../cli/runtime';
import { HookEngine } from '../../hooks/HookEngine';
import { buildAckPacket } from '../l4-transport/tcpPacketBuilder';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../types/failure';
import type { InFlightPacket } from '../../types/packets';
import type { PacketTrace } from '../../types/simulation';
import type { NetlabNode, NetworkTopology } from '../../types/topology';
import { flowKeyFromPacket } from '../../utils/hashFlow';
import type { SimulationEnginePort } from '../../simulation/enginePort';
import { MainThreadEngine } from '../../simulation/worker/MainThreadEngine';
import type { SimulationWorkerEvent } from '../../simulation/worker/protocol';
import { WorkerEngine, type WorkerLike } from '../../simulation/worker/WorkerEngine';
import { SimulationWorkerRuntime } from '../../simulation/worker/worker-engine-impl';
import { PortChannel } from './PortChannel';

const lacp = { key: 100, systemId: '02:00:00:00:10:ff', mode: 'active', channelId: 'po1' } as const;

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: id,
  position: { x: 0, y: 0 },
  data: { label: id, role: id === 'server' ? 'server' : 'client', layerId: 'l7', ip, mac },
});

/** client — sw — server, the switch and the server joined by fa0/1 and fa0/2 of po1. */
const bundled = (): NetworkTopology =>
  enrichTopology({
    nodes: [
      host('client', '10.10.0.1', '02:00:00:00:00:01'),
      {
        id: 'sw',
        type: 'switch',
        position: { x: 0, y: 0 },
        data: {
          label: 'sw',
          role: 'switch',
          layerId: 'l2',
          ports: [
            { id: 'fa0/1', name: 'fa0/1', macAddress: '02:00:00:00:10:01', lacp },
            { id: 'fa0/2', name: 'fa0/2', macAddress: '02:00:00:00:10:02', lacp },
            { id: 'fa0/3', name: 'fa0/3', macAddress: '02:00:00:00:10:03' },
          ],
        },
      },
      host('server', '10.10.0.20', '02:00:00:00:00:20'),
    ],
    edges: [
      { id: 'access', source: 'client', target: 'sw', targetHandle: 'fa0/3' },
      { id: 'po1-fa0-1', source: 'sw', target: 'server', sourceHandle: 'fa0/1' },
      { id: 'po1-fa0-2', source: 'sw', target: 'server', sourceHandle: 'fa0/2' },
    ],
    areas: [],
    routeTables: new Map(),
  });

const EDGE_OF: Record<string, string> = { 'fa0/1': 'po1-fa0-1', 'fa0/2': 'po1-fa0-2' };

/** A segment of one flow, the server's reply or the client's request. */
const segment = (from: 'server' | 'client', clientPort: number): InFlightPacket =>
  buildAckPacket(
    from === 'server'
      ? {
          srcNodeId: 'server',
          dstNodeId: 'client',
          srcIp: '10.10.0.20',
          dstIp: '10.10.0.1',
          srcPort: 443,
          dstPort: clientPort,
          seq: 1,
          ack: 1,
        }
      : {
          srcNodeId: 'client',
          dstNodeId: 'server',
          srcIp: '10.10.0.1',
          dstIp: '10.10.0.20',
          srcPort: clientPort,
          dstPort: 443,
          seq: 1,
          ack: 1,
        },
  );

/** The link the channel's hash gives the packet's flow among `up`. */
const hashed = (packet: InFlightPacket, up: string[]) =>
  EDGE_OF[
    new PortChannel({ id: 'po1', activeMemberPortIds: up }).selectMember(flowKeyFromPacket(packet))
      .memberPortId
  ]!;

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

async function send(
  engine: SimulationEnginePort,
  packet: InFlightPacket,
  failures: FailureState = EMPTY_FAILURE_STATE,
): Promise<PacketTrace> {
  const before = engine.getState().traces.length;
  await engine.send(packet, failures);
  return engine.getState().traces[before]!;
}

/** The links of po1 the packet itself was sent on (its create and forward hops name the same one). */
const bundleLinks = (trace: PacketTrace) => [
  ...new Set(
    trace.hops
      .filter(
        (hop) =>
          hop.activeEdgeId?.startsWith('po1-') &&
          hop.event !== 'arp-request' &&
          hop.event !== 'arp-reply',
      )
      .map((hop) => hop.activeEdgeId),
  ),
];

const fa01Down: FailureState = { ...EMPTY_FAILURE_STATE, downEdgeIds: new Set(['po1-fa0-1']) };

describe.each(engines)('LACP member choice on the %s engine', (_name, make) => {
  it('TC-3890: the server sends flows A (51514) and B (51516) on the members the hash picks, which differ', async () => {
    const engine = await make(bundled());
    const a = segment('server', 51514);
    const b = segment('server', 51516);
    const traceA = await send(engine, a);
    const traceB = await send(engine, b);
    engine.dispose();
    const both = ['fa0/1', 'fa0/2'];
    expect(hashed(a, both)).not.toBe(hashed(b, both));
    expect(traceA.status).toBe('delivered');
    expect(traceB.status).toBe('delivered');
    expect(bundleLinks(traceA)).toEqual([hashed(a, both)]);
    expect(bundleLinks(traceB)).toEqual([hashed(b, both)]);
  });

  it('TC-3891: the switch sends each client flow on its hashed member, though it learned the server on one member', async () => {
    const engine = await make(bundled());
    const both = ['fa0/1', 'fa0/2'];
    // The server's replies teach the switch its MAC, on the member each used.
    await send(engine, segment('server', 51514));
    await send(engine, segment('server', 51516));
    const requests = [51514, 51516, 51518, 51520, 51522, 51524].map((port) =>
      segment('client', port),
    );
    const members = new Set(requests.map((packet) => hashed(packet, both)));
    expect(members.size).toBe(2);
    for (const packet of requests) {
      const trace = await send(engine, packet);
      expect(trace.status).toBe('delivered');
      expect(bundleLinks(trace)).toEqual([hashed(packet, both)]);
    }
    engine.dispose();
  });

  it('TC-3892: with fa0/1 down, both of the server’s flows and the client’s leave on fa0/2', async () => {
    const engine = await make(bundled());
    // Learned first on fa0/1, which then fails.
    await send(engine, segment('server', 51514));
    for (const packet of [
      segment('server', 51514),
      segment('server', 51516),
      segment('client', 51514),
      segment('client', 51516),
    ]) {
      const trace = await send(engine, packet, fa01Down);
      expect(trace.status).toBe('delivered');
      expect(bundleLinks(trace)).toEqual(['po1-fa0-2']);
    }
    engine.dispose();
  });

  it('TC-3893: a frame the switch floods goes to the server on one member of po1, the hashed one', async () => {
    const engine = await make(bundled());
    // Nothing learned: the client's request is flooded.
    const packet = segment('client', 51516);
    const trace = await send(engine, packet);
    engine.dispose();
    const both = ['fa0/1', 'fa0/2'];
    expect(trace.status).toBe('delivered');
    expect(bundleLinks(trace)).toEqual([hashed(packet, both)]);
    const copies = trace.hops.flatMap((hop) => hop.flood?.copies ?? []);
    expect(copies.filter((copy) => JSON.stringify(copy).includes('po1-'))).toEqual([]);
  });
});
