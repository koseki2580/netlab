/**
 * REQ-637: every device on the segment that holds an address answers the ARP
 * request for it, and the asker keeps the answer it processed last (RFC 826).
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import type { PacketTrace } from '../types/simulation';
import type { NetlabEdge, NetlabNode, NetworkTopology } from '../types/topology';
import type { SimulationEnginePort } from './enginePort';
import { MainThreadEngine } from './worker/MainThreadEngine';
import type { SimulationWorkerEvent } from './worker/protocol';
import { WorkerEngine, type WorkerLike } from './worker/WorkerEngine';
import { SimulationWorkerRuntime } from './worker/worker-engine-impl';

const SHARED = '10.0.0.20';
const MAC = {
  asker: '02:00:00:00:00:01',
  one: '02:00:00:00:00:21',
  two: '02:00:00:00:00:22',
} as const;

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: 'client',
  position: { x: 0, y: 0 },
  data: { label: id, role: 'client', layerId: 'l7', ip, mac },
});
const bridge = (id: string, vlans: number[]): NetlabNode => ({
  id,
  type: 'switch',
  position: { x: 0, y: 0 },
  data: {
    label: id,
    role: 'switch',
    layerId: 'l2',
    ports: vlans.map((vlan, index) => ({
      id: `p${index + 1}`,
      name: `fa0/${index + 1}`,
      macAddress: `02:00:00:99:0${id.length}:0${index + 1}`,
      vlanMode: 'access' as const,
      accessVlan: vlan,
    })),
  },
});
const plug = (hostId: string, switchId: string, port: string) =>
  ({ id: `e-${hostId}`, source: hostId, target: switchId, targetHandle: port }) as NetlabEdge;
const net = (nodes: NetlabNode[], edges: NetlabEdge[]): NetworkTopology =>
  enrichTopology({ nodes, edges, areas: [], routeTables: new Map() });

/** The asker and the two holders on one switch. */
const oneSwitch = (over: { twoMac?: string; twoVlan?: number } = {}) =>
  net(
    [
      host('asker', '10.0.0.10', MAC.asker),
      host('one', SHARED, MAC.one),
      host('two', SHARED, over.twoMac ?? MAC.two),
      bridge('sw', [1, 1, over.twoVlan ?? 1]),
    ],
    [plug('asker', 'sw', 'p1'), plug('one', 'sw', 'p2'), plug('two', 'sw', 'p3')],
  );

const answers = (trace: PacketTrace) =>
  trace.hops
    .filter((hop) => hop.event === 'arp-reply' && hop.arpFrame?.payload.senderIp === SHARED)
    .map((hop) => [hop.nodeId, hop.arpFrame?.payload.senderMac]);
const questions = (trace: PacketTrace) =>
  trace.hops.filter(
    (hop) => hop.event === 'arp-request' && hop.arpFrame?.payload.targetIp === SHARED,
  );
const deliveredTo = (trace: PacketTrace) =>
  trace.hops.filter((hop) => hop.event === 'deliver').map((hop) => hop.nodeId);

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

describe.each(engines)('TC-3525: one address, two hosts, on the %s engine', (_name, make) => {
  it('both answer, the later MAC is kept, and the ping goes to and comes back from its host', async () => {
    const engine = await make(oneSwitch());
    const first = await engine.ping('asker', SHARED);
    expect(questions(first)).toHaveLength(1);
    expect(answers(first)).toEqual([
      ['one', MAC.one],
      ['two', MAC.two],
    ]);
    // A question that is answered is not listed as thrown away.
    expect(questions(first)[0]?.flood?.copies.map((copy) => copy.toNodeId) ?? []).toEqual([]);
    expect(first.hops.map((hop) => hop.step)).toEqual(first.hops.map((_, index) => index));
    expect(engine.getState().nodeArpTables['asker']?.[SHARED]).toBe(MAC.two);
    expect(deliveredTo(first)).toEqual(['two', 'asker']);
    expect(first.status).toBe('delivered');

    // What was learned lasts: nothing is asked again, and the same host gets it.
    const second = await engine.ping('asker', SHARED);
    expect(questions(second)).toEqual([]);
    expect(deliveredTo(second)).toEqual(['two', 'asker']);
    engine.dispose();
  });
});

describe('TC-3526: which holders answer, and in which order', () => {
  it('the holder fewer switches away answers first, so the farther one is kept', async () => {
    const topology = net(
      [
        host('asker', '10.0.0.10', MAC.asker),
        host('far', SHARED, MAC.one),
        host('near', SHARED, MAC.two),
        bridge('sw', [1, 1, 1]),
        bridge('sw22', [1, 1]),
      ],
      [
        plug('asker', 'sw', 'p1'),
        plug('near', 'sw', 'p2'),
        plug('far', 'sw22', 'p1'),
        {
          id: 'e-up',
          source: 'sw22',
          target: 'sw',
          sourceHandle: 'p2',
          targetHandle: 'p3',
        } as NetlabEdge,
      ],
    );
    const trace = await new MainThreadEngine(topology, new HookEngine()).ping('asker', SHARED);
    expect(answers(trace)).toEqual([
      ['near', MAC.two],
      ['far', MAC.one],
    ]);
    expect(deliveredTo(trace)).toEqual(['far', 'asker']);
  });

  it('a holder in another VLAN hears nothing and does not answer (802.1Q)', async () => {
    const engine = new MainThreadEngine(oneSwitch({ twoVlan: 20 }), new HookEngine());
    const trace = await engine.ping('asker', SHARED);
    expect(answers(trace)).toEqual([['one', MAC.one]]);
    expect(deliveredTo(trace)).toEqual(['one', 'asker']);
  });
});

describe('TC-3527: what reaches the holder it was not meant for', () => {
  it('a TCP SYN for the first holder goes to the second and is dropped there: no connection', async () => {
    const engine = new MainThreadEngine(oneSwitch(), new HookEngine());
    const result = await engine.tcpConnect('asker', 'one', 49152, 80);
    expect(result.success).toBe(false);
    const last = result.traces[0]?.hops[result.traces[0].hops.length - 1];
    expect([last?.nodeId, last?.event]).toEqual(['two', 'drop']);
  });

  it('a router that answered last takes the ping for its address, and does not send it on', async () => {
    const thief = host('one', '10.0.0.1', MAC.one);
    const gateway: NetlabNode = {
      id: 'gw',
      type: 'router',
      position: { x: 0, y: 0 },
      data: {
        label: 'gw',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'lan',
            name: 'lan',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: MAC.two,
          },
        ],
      },
    };
    const topology = net(
      [host('asker', '10.0.0.10', MAC.asker), thief, bridge('sw', [1, 1, 1]), gateway],
      [
        plug('asker', 'sw', 'p1'),
        plug('one', 'sw', 'p2'),
        {
          id: 'e-gw',
          source: 'gw',
          target: 'sw',
          sourceHandle: 'lan',
          targetHandle: 'p3',
        } as NetlabEdge,
      ],
    );
    const trace = await new MainThreadEngine(topology, new HookEngine()).ping('asker', '10.0.0.1');
    const replies = trace.hops.filter((hop) => hop.event === 'arp-reply');
    expect(replies.map((hop) => hop.nodeId)).toEqual(['one', 'gw']);
    expect(deliveredTo(trace)).toEqual(['gw', 'asker']);
  });

  it('two devices that share one MAC as well give one answer, as before', async () => {
    const engine = new MainThreadEngine(oneSwitch({ twoMac: MAC.one }), new HookEngine());
    const trace = await engine.ping('asker', SHARED);
    expect(answers(trace)).toEqual([['one', MAC.one]]);
    expect(trace.status).toBe('delivered');
  });
});
