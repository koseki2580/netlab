import type { WorkerLike } from './WorkerEngine';

/**
 * A worker that is started asynchronously, e.g. once its code has been loaded. Messages posted before
 * it exists are queued; a failure to start it is reported through `onerror`, as a worker that fails
 * to load reports it.
 */
export function createDeferredWorker(start: () => Promise<WorkerLike>): WorkerLike {
  let worker: WorkerLike | null = null;
  let terminated = false;
  const queue: unknown[] = [];

  const deferred: WorkerLike = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(message) {
      if (terminated) return;
      if (worker) worker.postMessage(message);
      else queue.push(message);
    },
    terminate() {
      terminated = true;
      queue.length = 0;
      worker?.terminate();
    },
  };

  start().then(
    (started) => {
      if (terminated) {
        started.terminate();
        return;
      }
      worker = started;
      started.onmessage = (event) => deferred.onmessage?.(event);
      started.onerror = (event) => deferred.onerror?.(event);
      started.onmessageerror = (event) => deferred.onmessageerror?.(event);
      queue.splice(0).forEach((message) => started.postMessage(message));
    },
    (error: unknown) => {
      if (terminated) return;
      const message = error instanceof Error ? error.message : String(error);
      deferred.onerror?.({ message } as ErrorEvent);
    },
  );

  return deferred;
}
