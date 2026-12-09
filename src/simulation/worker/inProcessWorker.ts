import { protocolPacks } from '../../protocols/packs';
import type { SimulationWorkerEvent } from './protocol';
import type { WorkerLike } from './WorkerEngine';
import { createDeferredWorker } from './deferredWorker';

/**
 * The worker's runtime on the main thread, behind the worker interface: what a `WorkerEngine` falls
 * back to once its worker cannot start (REQ-542). Messages are cloned both ways, as a worker's are.
 */
export function createInProcessWorker(): WorkerLike {
  return createDeferredWorker(async () => {
    const { SimulationWorkerRuntime } = await import('./worker-engine-impl');
    // As in worker.entry.ts: IPv6 hops need ICMPv6 and ND bytes synchronously (REQ-322).
    const ready = protocolPacks.loadWire('icmpv6').catch(() => undefined);
    let stopped = false;
    const worker: WorkerLike = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      postMessage(message) {
        if (stopped) return;
        const copy = structuredClone(message);
        void ready.then(() => (stopped ? undefined : runtime.handle(copy)));
      },
      terminate() {
        stopped = true;
      },
    };
    const runtime = new SimulationWorkerRuntime((event) => {
      if (stopped) return;
      const data = structuredClone(event);
      queueMicrotask(() => worker.onmessage?.({ data } as MessageEvent<SimulationWorkerEvent>));
    });
    return worker;
  });
}
