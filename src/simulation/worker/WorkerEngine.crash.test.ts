/**
 * REQ-542: a worker that keeps failing is started again a bounded number of times, then the engine
 * runs on the main thread; no failure surfaces as an unhandled rejection.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HookEngine } from '../../hooks/HookEngine';
import { singleRouterTopology } from '../__fixtures__/topologies';
import type { SimulationWorkerEvent } from './protocol';
import { WorkerEngine, type WorkerLike } from './WorkerEngine';
import { SimulationWorkerRuntime } from './worker-engine-impl';

/** A worker that fails as a worker that cannot load does: an error event, after construction. */
class FailingWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  constructor() {
    setTimeout(() => this.onerror?.({ message: 'Failed to load the worker script' } as ErrorEvent));
  }

  postMessage(): void {}

  terminate(): void {}
}

/** A worker backed by the real runtime; `fail()` makes it fail as a crashed worker does. */
class RuntimeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  /** Commands other than `seed` are swallowed, so they are still in flight when it fails. */
  stall = false;
  private terminated = false;
  private readonly runtime = new SimulationWorkerRuntime((event) => {
    if (!this.terminated) this.onmessage?.({ data: event } as MessageEvent<SimulationWorkerEvent>);
  });

  postMessage(message: unknown): void {
    if (this.terminated) return;
    if (this.stall && (message as { type?: string }).type !== 'seed') return;
    void this.runtime.handle(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  fail(): void {
    this.onerror?.({ message: 'worker crashed' } as ErrorEvent);
  }
}

/** A worker that loads but never answers, as one stalled by a busy page does. */
class SilentWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;

  postMessage(): void {}

  terminate(): void {}
}

const ROUTER_IP = '10.0.0.1';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a simulation worker that fails (REQ-542)', () => {
  // TC-3313
  it('is started again 3 times with a growing delay, then the engine runs on the main thread', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const startedAt: number[] = [];
    const engine = new WorkerEngine(singleRouterTopology(), new HookEngine(), {
      createWorker: () => {
        startedAt.push(performance.now());
        return new FailingWorker();
      },
      timeoutMs: 5000,
    });

    const trace = await engine.ping('client-1', ROUTER_IP);

    expect(trace.status).toBe('delivered');
    expect(startedAt).toHaveLength(4);
    const gaps = startedAt.slice(1).map((time, i) => time - startedAt[i]!);
    expect(gaps[0]).toBeGreaterThanOrEqual(90);
    expect(gaps[1]).toBeGreaterThanOrEqual(190);
    expect(gaps[2]).toBeGreaterThanOrEqual(390);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toMatch(/^\[netlab\]/);
    expect(message).toContain('Failed to load the worker script');
    expect(message).toContain('useMainThread');
    engine.dispose();
  });

  // TC-3314
  it('that fails once is replaced by a worker that answers, and nothing is logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let started = 0;
    const engine = new WorkerEngine(singleRouterTopology(), new HookEngine(), {
      createWorker: () => {
        started += 1;
        return started === 1 ? new FailingWorker() : new RuntimeWorker();
      },
      timeoutMs: 5000,
    });

    const trace = await engine.ping('client-1', ROUTER_IP);

    expect(trace.status).toBe('delivered');
    expect(started).toBe(2);
    expect(warn).not.toHaveBeenCalled();
    engine.dispose();
  });

  // TC-3315
  it('after it was ready rejects what was in flight as crashed, and the next worker answers', async () => {
    const workers: RuntimeWorker[] = [];
    const engine = new WorkerEngine(singleRouterTopology(), new HookEngine(), {
      createWorker: () => {
        const worker = new RuntimeWorker();
        workers.push(worker);
        return worker;
      },
      timeoutMs: 5000,
    });
    await engine.ready();
    const first = workers[0]!;
    first.stall = true;

    const inFlight = engine.ping('client-1', ROUTER_IP);
    engine.addJoinedGroup('client-1', '239.1.1.1');
    engine.addMulticastMembership('switch-1', 1, '01:00:5e:01:01:01', 'p1');
    engine.step();
    await new Promise((done) => setTimeout(done, 10));
    first.fail();

    await expect(inFlight).rejects.toThrow(/^\[netlab\] simulation worker crashed/);
    const trace = await engine.ping('client-1', ROUTER_IP);
    expect(trace.status).toBe('delivered');
    expect(workers).toHaveLength(2);
    engine.dispose();
  });

  // TC-3317
  it('that never answers its start counts as failing before it is ready', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    let started = 0;
    try {
      const engine = new WorkerEngine(singleRouterTopology(), new HookEngine(), {
        createWorker: () => {
          started += 1;
          return new SilentWorker();
        },
        timeoutMs: 20,
      });

      const trace = await engine.ping('client-1', ROUTER_IP);

      expect(trace.status).toBe('delivered');
      expect(started).toBe(4);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('did not answer');
      await new Promise((done) => setTimeout(done, 0));
      expect(unhandled).toEqual([]);
      engine.dispose();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
