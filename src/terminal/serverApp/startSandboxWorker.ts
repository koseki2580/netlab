/**
 * Starts the server-app sandbox's worker from its own module file (dev server and demo build). The
 * library build swaps this module for `startSandboxWorker.inline.ts` (REQ-540; see vite.config.ts).
 */
export function startSandboxWorker(): Worker {
  return new Worker(new URL('./sandbox.worker.ts', import.meta.url), { type: 'module' });
}
