import { describe, expect, it, vi } from 'vitest';
import { HookEngine } from '../../hooks/HookEngine';
import { EMPTY_FAILURE_STATE } from '../../types/failure';
import { directTopology } from '../__fixtures__/topologies';
import { makePacket } from '../__fixtures__/helpers';
import type { SimulationWorkerEvent } from './protocol';
import { WorkerEngine, type WorkerLike } from './WorkerEngine';
import { SimulationWorkerRuntime } from './worker-engine-impl';

class RuntimeBackedWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  private readonly pending: Promise<void>[] = [];
  private readonly runtime = new SimulationWorkerRuntime((event) => {
    this.onmessage?.({ data: event } as MessageEvent<SimulationWorkerEvent>);
  });

  postMessage(message: unknown): void {
    this.pending.push(this.runtime.handle(message));
  }

  terminate(): void {
    this.pending.length = 0;
  }

  async flush(): Promise<void> {
    await Promise.all(this.pending.splice(0));
  }
}

class SilentWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  postMessage(_message?: unknown): void {
    // Intentionally left silent for timeout coverage.
  }

  terminate(): void {
    return undefined;
  }
}

describe('WorkerEngine', () => {
  it('correlates worker requests and mirrors state responses', async () => {
    const fakeWorker = new RuntimeBackedWorker();
    const engine = new WorkerEngine(directTopology(), new HookEngine(), {
      createWorker: () => fakeWorker,
      timeoutMs: 100,
    });
    await fakeWorker.flush();
    await engine.ready();

    await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));
    await fakeWorker.flush();

    expect(engine.getState().traces).toHaveLength(1);
  });

  it('keeps synchronous step API while updating from worker state events', async () => {
    const fakeWorker = new RuntimeBackedWorker();
    const engine = new WorkerEngine(directTopology(), new HookEngine(), {
      createWorker: () => fakeWorker,
      timeoutMs: 100,
    });
    await fakeWorker.flush();
    await engine.ready();
    await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));

    engine.step();
    await fakeWorker.flush();

    expect(engine.getState().currentStep).toBe(0);
  });

  // TC-340 — play after a send walks the trace; it used to stay at the start.
  it('plays a sent trace through to its last hop, and pause holds it', async () => {
    vi.useFakeTimers();
    try {
      const fakeWorker = new RuntimeBackedWorker();
      const engine = new WorkerEngine(directTopology(), new HookEngine(), {
        createWorker: () => fakeWorker,
        timeoutMs: 100_000,
      });
      await fakeWorker.flush();
      await engine.ready();
      await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));
      await fakeWorker.flush();
      const hops = engine.getState().traces[0]?.hops.length ?? 0;
      expect(hops).toBeGreaterThan(1);

      engine.play(100);
      await fakeWorker.flush();
      expect(engine.getState().status).toBe('running');
      await vi.advanceTimersByTimeAsync(100);
      expect(engine.getState().currentStep).toBe(0);

      engine.pause();
      await fakeWorker.flush();
      await vi.advanceTimersByTimeAsync(1000);
      expect(engine.getState().currentStep).toBe(0);
      expect(engine.getState().status).toBe('paused');

      engine.play(100);
      await fakeWorker.flush();
      await vi.advanceTimersByTimeAsync(100 * hops);
      expect(engine.getState().currentStep).toBe(hops - 1);
      expect(engine.getState().status).toBe('done');
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects requests that time out', async () => {
    // Ready, then silent: a request after the seed is never answered. (A worker silent from the
    // start counts as failing before it is ready: TC-3317.)
    class SeedOnlyWorker extends SilentWorker {
      override postMessage(message: unknown): void {
        const { type, id } = message as { type?: string; id?: string };
        if (type === 'seed') {
          setTimeout(() =>
            this.onmessage?.({
              data: { type: 'ready', id },
            } as MessageEvent<SimulationWorkerEvent>),
          );
        }
      }
    }
    const engine = new WorkerEngine(directTopology(), new HookEngine(), {
      createWorker: () => new SeedOnlyWorker(),
      timeoutMs: 20,
    });

    await engine.ready();
    await expect(engine.ping('client-1', '203.0.113.10')).rejects.toThrow(/timed out/);
    engine.dispose();
  });

  it('replays worker hook events through the main-thread hook engine', async () => {
    const fakeWorker = new RuntimeBackedWorker();
    const hookEngine = new HookEngine();
    const onCreate = vi.fn(async (_ctx, next) => next());
    hookEngine.on('packet:create', onCreate);
    const engine = new WorkerEngine(directTopology(), hookEngine, {
      createWorker: () => fakeWorker,
      timeoutMs: 100,
    });
    await fakeWorker.flush();
    await engine.ready();
    await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));

    engine.step();
    await fakeWorker.flush();

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ sourceNodeId: 'client-1' }),
      expect.any(Function),
    );
  });

  async function startedEngine(): Promise<{ engine: WorkerEngine; worker: RuntimeBackedWorker }> {
    const worker = new RuntimeBackedWorker();
    const engine = new WorkerEngine(directTopology(), new HookEngine(), {
      createWorker: () => worker,
      timeoutMs: 1000,
    });
    await worker.flush();
    await engine.ready();
    return { engine, worker };
  }

  // TC-2910 — the worker engine forgot the sent packet unless a hop was
  // selected, so a resend (and autoRecompute) did nothing.
  it('remembers the last sent packet like the main-thread engine: kept by reset, dropped by clear and clearTraces', async () => {
    const { engine, worker } = await startedEngine();
    const packet = makePacket('last', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10');

    await engine.send(packet);
    await worker.flush();
    expect(engine.getLastPacket()?.id).toBe('last');

    engine.reset();
    await worker.flush();
    expect(engine.getLastPacket()?.id).toBe('last');

    engine.clearTraces();
    expect(engine.getLastPacket()).toBeNull();

    await engine.send(packet);
    engine.clear();
    expect(engine.getLastPacket()).toBeNull();
    engine.dispose();
  });

  // TC-2911 — a resend under a failure sends a new trace on the worker engine.
  it('resends the last packet as a new trace under the given failure', async () => {
    const { engine, worker } = await startedEngine();
    await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));
    await worker.flush();

    await engine.resend({ ...EMPTY_FAILURE_STATE, downEdgeIds: new Set(['e1']) });
    await worker.flush();

    const state = engine.getState();
    expect(state.traces).toHaveLength(2);
    const current = state.traces.find((trace) => trace.packetId === state.currentTraceId);
    expect(current?.packetId).not.toBe('p1');
    expect(current?.status).toBe('dropped');
    engine.dispose();
  });

  // TC-2912 — two resends in one millisecond get different ids on the worker engine too.
  it('gives two resends in the same millisecond different ids, and the current trace is the newer', async () => {
    const { engine, worker } = await startedEngine();
    await engine.send(makePacket('p1', 'client-1', 'server-1', '10.0.0.10', '203.0.113.10'));
    await worker.flush();
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      await engine.resend(EMPTY_FAILURE_STATE);
      await engine.resend({ ...EMPTY_FAILURE_STATE, downEdgeIds: new Set(['e1']) });
      await worker.flush();
    } finally {
      vi.restoreAllMocks();
    }

    const state = engine.getState();
    const [, first, second] = state.traces;
    expect(first?.packetId).not.toBe(second?.packetId);
    const current = state.traces.find((trace) => trace.packetId === state.currentTraceId);
    expect(current?.status).toBe('dropped');
    engine.dispose();
  });
});
