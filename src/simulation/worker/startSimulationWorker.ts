/**
 * Starts the simulation worker from its own module file, as this repository's dev server and demo
 * build serve it: code-split, its wire tiers loaded on first use (REQ-312). The library build swaps
 * this module for `startSimulationWorker.inline.ts` (REQ-540; see vite.config.ts).
 */
export function startSimulationWorker(): Worker {
  return new Worker(new URL('./worker.entry.ts', import.meta.url), { type: 'module' });
}
