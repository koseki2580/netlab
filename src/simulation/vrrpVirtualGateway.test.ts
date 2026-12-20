import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../cli/runtime';
import { HookEngine } from '../hooks/HookEngine';
import { EMPTY_FAILURE_STATE, type FailureState } from '../types/failure';
import type { PacketTrace } from '../types/simulation';
import type { NetlabNode, NetworkTopology } from '../types/topology';
import { IcmpBuilder } from './pipeline/builders/IcmpBuilder';
import { MainThreadEngine } from './worker/MainThreadEngine';
import { WorkerEngine, type WorkerLike } from './worker/WorkerEngine';
import type { SimulationWorkerEvent } from './worker/protocol';
import { SimulationWorkerRuntime } from './worker/worker-engine-impl';

const lastOf = <T>(items: readonly T[]): T => items[items.length - 1]!;

/** The worker runtime, run in this thread: what the real worker would do, message by message. */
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

const VIRTUAL_IP = '10.10.0.1';
/** VRID 10 is 0a: the virtual router MAC 00-00-5E-00-01-0A (RFC 9568 §7.3). */
const VIRTUAL_MAC = '00:00:5e:00:01:0a';

const router = (id: 'r1' | 'r2', priority: number): NetlabNode => {
  const n = id === 'r1' ? 2 : 3;
  return {
    id,
    type: 'router',
    position: { x: 0, y: 0 },
    data: {
      label: id,
      role: 'router',
      layerId: 'l3',
      interfaces: [
        {
          id: `${id}-lan`,
          name: 'lan',
          ipAddress: `10.10.0.${n}`,
          prefixLength: 24,
          macAddress: `02:00:00:00:0${n}:01`,
          vrrp: { vrid: 10, virtualIp: VIRTUAL_IP, priority },
        },
        {
          id: `${id}-wan`,
          name: 'wan',
          ipAddress: `192.168.1.${n}`,
          prefixLength: 24,
          macAddress: `02:00:00:00:0${n}:02`,
        },
      ],
    },
  };
};

const sw = (id: string, ports: number): NetlabNode => ({
  id,
  type: 'switch',
  position: { x: 0, y: 0 },
  data: {
    label: id,
    role: 'switch',
    layerId: 'l2',
    ports: Array.from({ length: ports }, (_, i) => ({
      id: `p${i}`,
      name: `fa0/${i}`,
      macAddress: `02:00:00:00:${id === 'sw' ? 10 : 11}:0${i}`,
    })),
  },
});

const host = (id: string, ip: string, mac: string): NetlabNode => ({
  id,
  type: id === 'srv' ? 'server' : 'client',
  position: { x: 0, y: 0 },
  data: { label: id, role: id === 'srv' ? 'server' : 'client', layerId: 'l7', ip, mac },
});

/**
 * A LAN whose gateway is VRRP group 10 (R1 priority 120, R2 100, virtual
 * address 10.10.0.1), and a server behind both routers.
 */
function vrrpLan(order: 'lan-first' | 'server-first' = 'lan-first'): NetworkTopology {
  const serverSide = [
    { id: 'w-r1', source: 'r1', target: 'sw2', sourceHandle: 'r1-wan', targetHandle: 'p0' },
    { id: 'w-r2', source: 'r2', target: 'sw2', sourceHandle: 'r2-wan', targetHandle: 'p1' },
    { id: 'w-srv', source: 'sw2', target: 'srv', sourceHandle: 'p2' },
  ];
  const lanSide = [
    { id: 'e-pc', source: 'pc', target: 'sw', targetHandle: 'p0' },
    { id: 'e-r1', source: 'r1', target: 'sw', sourceHandle: 'r1-lan', targetHandle: 'p1' },
    { id: 'e-r2', source: 'r2', target: 'sw', sourceHandle: 'r2-lan', targetHandle: 'p2' },
  ];
  return enrichTopology({
    nodes: [
      host('pc', '10.10.0.20', '02:00:00:00:20:20'),
      sw('sw', 3),
      router('r1', 120),
      router('r2', 100),
      sw('sw2', 3),
      host('srv', '192.168.1.10', '02:00:00:00:30:30'),
    ],
    edges: order === 'lan-first' ? [...lanSide, ...serverSide] : [...serverSide, ...lanSide],
    areas: [],
    routeTables: new Map(),
  });
}

const echo = (dstNodeId: string, dstIp = VIRTUAL_IP) =>
  new IcmpBuilder().buildEchoRequest('pc', dstNodeId, '10.10.0.20', dstIp, 64);

const R1_DOWN: FailureState = { ...EMPTY_FAILURE_STATE, downNodeIds: new Set(['r1']) };

/** One engine, either kind, as a test sees it. */
interface Engine {
  send(packet: ReturnType<typeof echo>, failure?: FailureState): Promise<PacketTrace>;
  /** A trace computed alone, so several can run at once. */
  precompute(packet: ReturnType<typeof echo>, failure?: FailureState): Promise<PacketTrace>;
  dispose(): void;
}

type Order = Parameters<typeof vrrpLan>[0];

async function mainThread(order?: Order): Promise<Engine> {
  const engine = new MainThreadEngine(vrrpLan(order), new HookEngine());
  return {
    precompute: (packet, failure = EMPTY_FAILURE_STATE) => engine.precompute(packet, failure),
    send: async (packet, failure = EMPTY_FAILURE_STATE) => {
      await engine.send(packet, failure);
      return lastOf(engine.getState().traces);
    },
    dispose: () => engine.dispose(),
  };
}

async function worker(order?: Order): Promise<Engine> {
  const engine = new WorkerEngine(vrrpLan(order), new HookEngine(), {
    createWorker: () => new RuntimeBackedWorker(),
    timeoutMs: 2000,
  });
  await engine.ready();
  return {
    precompute: (packet, failure = EMPTY_FAILURE_STATE) => engine.precompute(packet, failure),
    send: async (packet, failure = EMPTY_FAILURE_STATE) => {
      await engine.send(packet, failure);
      return lastOf(engine.getState().traces);
    },
    dispose: () => engine.dispose(),
  };
}

/** Who answered the ARP question for the virtual address, and with which MAC. */
const arpAnswers = (trace: PacketTrace) =>
  trace.hops
    .filter((hop) => hop.event === 'arp-reply' && hop.arpFrame?.payload.senderIp === VIRTUAL_IP)
    .map((hop) => ({ by: hop.nodeId, mac: hop.arpFrame!.payload.senderMac }));

/** The host's frame onto the LAN: the MAC it was sent to. */
const firstFrameMac = (trace: PacketTrace) =>
  trace.hops.find((hop) => hop.nodeId === 'pc' && hop.event === 'forward')?.dstMac;

const deliveredAt = (trace: PacketTrace) =>
  trace.status === 'delivered' ? lastOf(trace.hops).nodeId : null;

/** The routers the packet passed, in order of first visit. */
const routers = (trace: PacketTrace) =>
  [...new Set(trace.hops.map((hop) => hop.nodeId))].filter((id) => id.startsWith('r'));

describe.each([
  ['main-thread', mainThread],
  ['worker', worker],
])('VRRP virtual gateway (%s engine)', (_name, make) => {
  it('TC-3900: the master answers ARP for the virtual address with the virtual MAC, and takes the frame', async () => {
    const engine = await make();
    const trace = await engine.send(echo('r1'));
    engine.dispose();
    expect(arpAnswers(trace)).toEqual([{ by: 'r1', mac: VIRTUAL_MAC }]);
    expect(firstFrameMac(trace)).toBe(VIRTUAL_MAC);
    expect(deliveredAt(trace)).toBe('r1');
  });

  it('TC-3901: the backup never answers for the virtual address: a send meant for R2 reaches the master', async () => {
    const engine = await make();
    const trace = await engine.send(echo('r2'));
    engine.dispose();
    expect(arpAnswers(trace)).toEqual([{ by: 'r1', mac: VIRTUAL_MAC }]);
    expect(trace.hops.some((hop) => hop.nodeId === 'r2')).toBe(false);
    expect(deliveredAt(trace)).toBe('r1');
  });

  it('TC-3902: with the master off, the backup answers for the virtual address with the same virtual MAC', async () => {
    const engine = await make();
    const before = await engine.send(echo('r1'));
    const after = await engine.send(echo('r2'), R1_DOWN);
    const fresh = await make();
    const asked = await fresh.send(echo('r2'), R1_DOWN);
    engine.dispose();
    fresh.dispose();
    expect(deliveredAt(before)).toBe('r1');
    // The host's ARP entry still holds: the virtual MAC did not change.
    expect(firstFrameMac(after)).toBe(VIRTUAL_MAC);
    expect(deliveredAt(after)).toBe('r2');
    expect(arpAnswers(asked)).toEqual([{ by: 'r2', mac: VIRTUAL_MAC }]);
    expect(deliveredAt(asked)).toBe('r2');
  });

  it('TC-3903: a host’s packet to another network goes to the virtual MAC and is forwarded by the master', async () => {
    const engine = await make();
    const up = await engine.send(echo('srv', '192.168.1.10'));
    const down = await engine.send(echo('srv', '192.168.1.10'), R1_DOWN);
    engine.dispose();
    expect(arpAnswers(up)).toEqual([{ by: 'r1', mac: VIRTUAL_MAC }]);
    expect(firstFrameMac(up)).toBe(VIRTUAL_MAC);
    expect(deliveredAt(up)).toBe('srv');
    expect(routers(up)).toEqual(['r1']);
    expect(firstFrameMac(down)).toBe(VIRTUAL_MAC);
    expect(deliveredAt(down)).toBe('srv');
    expect(routers(down)).toEqual(['r2']);
  });

  it('TC-3910: two sends at once under different failures each elect the master of their own', async () => {
    const engine = await make();
    const toServer = () => echo('srv', '192.168.1.10');
    const [down, up] = await Promise.all([
      engine.precompute(toServer(), R1_DOWN),
      engine.precompute(toServer()),
    ]);
    const [upFirst, downSecond] = await Promise.all([
      engine.precompute(toServer()),
      engine.precompute(toServer(), R1_DOWN),
    ]);
    engine.dispose();
    for (const trace of [down, downSecond]) {
      expect(deliveredAt(trace)).toBe('srv');
      expect(routers(trace)).toEqual(['r2']);
    }
    for (const trace of [up, upFirst]) {
      expect(deliveredAt(trace)).toBe('srv');
      expect(routers(trace)).toEqual(['r1']);
    }
  });

  it.each(['lan-first', 'server-first'] as const)(
    'TC-3911: whichever side is drawn first (%s), the master forwards to the server, not back down the LAN',
    async (order) => {
      const engine = await make(order);
      const up = await engine.send(echo('srv', '192.168.1.10'));
      const down = await engine.send(echo('srv', '192.168.1.10'), R1_DOWN);
      engine.dispose();
      expect(deliveredAt(up)).toBe('srv');
      expect(routers(up)).toEqual(['r1']);
      expect(deliveredAt(down)).toBe('srv');
      expect(routers(down)).toEqual(['r2']);
    },
  );
});
