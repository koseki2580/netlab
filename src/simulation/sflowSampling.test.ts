/**
 * REQ-741: a switch that samples 1 in N with sFlow (RFC 3176) counts the
 * packets it forwards across sends, as the engine's other learned state does,
 * and starts counting again when the engine is cleared. Both engines alike.
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import type { PacketTrace } from '../types/simulation';
import type { NetlabNode, NetworkTopology } from '../types/topology';
import { makePacket } from './__fixtures__/helpers';
import type { SimulationEnginePort } from './enginePort';
import { MainThreadEngine } from './worker/MainThreadEngine';
import type { SimulationWorkerEvent } from './worker/protocol';
import { WorkerEngine, type WorkerLike } from './worker/WorkerEngine';
import { SimulationWorkerRuntime } from './worker/worker-engine-impl';

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: id === 'server' ? 'server' : 'client',
  position: { x: 0, y: 0 },
  data: { label: id, role: id === 'server' ? 'server' : 'client', layerId: 'l7', ip, mac },
});

/** client — sw — server, sw sampling 1 in `rate`. */
const lan = (rate: number): NetworkTopology =>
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
          sflow: { enabled: true, rate },
          ports: [
            { id: 'p1', name: 'fa0/1', macAddress: '02:00:00:00:02:01' },
            { id: 'p2', name: 'fa0/2', macAddress: '02:00:00:00:02:02' },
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

const sampled = (trace: PacketTrace | undefined) =>
  trace?.hops.some((hop) => hop.observabilityTrace?.kind === 'sflow:sampled') ?? false;

let sent = 0;
/** Sends `count` packets one at a time; which of them the switch sampled, from 1. */
async function sendOneByOne(engine: SimulationEnginePort, count: number): Promise<number[]> {
  const ids = Array.from({ length: count }, () => `sflow-${++sent}`);
  for (const id of ids) {
    await engine.send(makePacket(id, 'client', 'server', '10.0.0.10', '10.0.0.20'));
  }
  const { traces } = engine.getState();
  return ids
    .map((id, at) => (sampled(traces.find((trace) => trace.packetId === id)) ? at + 1 : 0))
    .filter((place) => place > 0);
}

describe.each(engines)('TC-3760: sFlow 1 in N across sends, on the %s engine', (_name, make) => {
  it('1 in 4 of 8 packets sent one at a time: packets 4 and 8 are sampled', async () => {
    const engine = await make(lan(4));
    const places = await sendOneByOne(engine, 8);
    const delivered = engine.getState().traces.every((trace) => trace.status === 'delivered');
    engine.dispose();
    expect(delivered).toBe(true);
    expect(places).toEqual([4, 8]);
  });
  it('1 in 1 samples every packet', async () => {
    const engine = await make(lan(1));
    const places = await sendOneByOne(engine, 3);
    engine.dispose();
    expect(places).toEqual([1, 2, 3]);
  });
});

describe.each(engines)(
  'TC-3761: clearing the engine starts the count again, on the %s engine',
  (_name, make) => {
    it('3 packets, clear, 4 packets at 1 in 4: only the 4th after the clear is sampled', async () => {
      const engine = await make(lan(4));
      const before = await sendOneByOne(engine, 3);
      engine.clear();
      const after = await sendOneByOne(engine, 4);
      engine.dispose();
      expect(before).toEqual([]);
      expect(after).toEqual([4]);
    });
    it('a precompute, which commits nothing, is not counted', async () => {
      const engine = await make(lan(4));
      await sendOneByOne(engine, 3);
      const probe = await engine.precompute(
        makePacket('sflow-probe', 'client', 'server', '10.0.0.10', '10.0.0.20'),
      );
      const next = await sendOneByOne(engine, 1);
      engine.dispose();
      expect(sampled(probe)).toBe(false);
      expect(next).toEqual([1]);
    });
  },
);
