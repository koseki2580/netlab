/// <reference types="vite/client" />
/**
 * The library build's simulation worker (REQ-540): its code is inlined into this module and started
 * from a blob URL, so no consumer bundler, dev server or site layout has to find a worker file. This
 * module is loaded only when an engine first starts a worker. vite.config.ts swaps it in for
 * `startSimulationWorker.ts`.
 */
import SimulationWorker from './worker.entry.ts?worker&inline';

export function startSimulationWorker(): Worker {
  return new SimulationWorker({ name: 'netlab-simulation' });
}
