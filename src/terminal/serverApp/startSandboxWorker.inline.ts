/// <reference types="vite/client" />
/**
 * The library build's sandbox worker (REQ-540): its code is inlined and started from a blob URL, so
 * no consumer has to find a worker file. vite.config.ts swaps it in for `startSandboxWorker.ts`.
 */
import SandboxWorker from './sandbox.worker.ts?worker&inline';

export function startSandboxWorker(): Worker {
  return new SandboxWorker({ name: 'netlab-app-sandbox' });
}
