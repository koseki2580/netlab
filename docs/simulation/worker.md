# Simulation Worker

The simulation worker moves simulation execution behind a worker-capable facade while preserving the existing `SimulationEngine` public API used by demos, React contexts, sandbox flows, and tests.

## Goals

- Keep UI reads synchronous: `getState()`, `getTopology()`, selectors, `step()`, `reset()`, `pause()`, and `setHighlightMode()` remain callable without awaiting.
- Run expensive packet forwarding commands off the main thread when a browser `Worker` is available.
- Fall back to in-thread execution for SSR, Vitest, Storybook, and hosts that disable workers.
- Preserve deterministic sandbox replay by sending only structured-cloneable data through the worker boundary.
- Replay serializable hook events from the worker back through the main-thread `HookEngine`.

## Architecture

`SimulationEngine` is a facade. It delegates to one of two implementations:

- `WorkerEngine`: browser-only worker proxy. It owns a worker instance, tracks request correlation ids, mirrors the latest `SimulationState`, and notifies facade subscribers when worker state changes.
- `MainThreadEngine`: synchronous in-thread fallback. It wraps the extracted local engine implementation and is selected when workers are unavailable or `useMainThread: true` is passed.

The extracted local implementation owns the actual `ForwardingPipeline`, `TraceRecorder`, `ServiceOrchestrator`, timers, PMTU cache, and trace state. The worker entry creates this local implementation inside the worker and dispatches commands against it.

## Public API Compatibility

The facade constructor remains:

```ts
new SimulationEngine(topology, hookEngine, opts?)
```

`opts.useMainThread` forces fallback. Without that option, the facade selects `WorkerEngine` only when a browser module worker can be constructed.

`opts.arpCache` sets how long what devices learn by ARP is kept: `'persist'` (the default) keeps it for the life of the engine, so a device asks for an address only before its first send to it; `'per-send'` starts every send with nothing learned, as before the option existed. `reset()` keeps what was learned, `clearTraces()` and `clear()` empty it, a probe (`precompute`) reads it without adding to it, and an entry is dropped when its address moves to another device. Both implementations honour it: `WorkerEngine` passes it to the worker in `seed`.

The synchronous state API returns the last known state mirror:

- `WorkerEngine.getState()` returns the most recent worker-confirmed state.
- Commands that mutate state return promises when the existing API already returns a promise, such as `send()`, `ping()`, `traceroute()`, service simulations, TCP operations, and transfers.
- Existing synchronous controls enqueue a worker command and update after the worker responds. They stay synchronous at the facade boundary for compatibility.

## Protocol

All messages are runtime-validated before dispatch.

Commands:

- `seed`: initialize a worker engine from topology, state, play interval, trace detail level and ARP cache mode.
- `getState`: request a state snapshot.
- `setState`: replace engine state.
- `step`: advance the selected trace by one hop.
- `send`: send an in-flight packet.
- `ping`, `traceroute`, `simulateDhcp`, `simulateDns`, `tcpConnect`, `tcpDisconnect`, `sendTransfer`: proxy existing async engine operations.
- `reset`, `clear`, `clearTraces`, `selectTrace`, `selectHop`, `setPlayInterval`, `setHighlightMode`: proxy existing control operations.
- `exportPcapRecords`: request serializable PCAP records for main-thread byte serialization.
- `dispose`: clear timers and release worker resources.

Events:

- `ready`: worker accepted the seed payload.
- `state`: latest simulation state mirror.
- `result`: command result for a request id.
- `hook`: serializable hook envelope to replay on the main thread.
- `error`: protocol or engine failure.
- `disposed`: worker engine has been disposed.

The worker never receives functions, DOM objects, React state, or `HookEngine` instances.

## Error Handling And Respawn

`WorkerEngine` rejects the matching request when the worker posts an `error` event. If the worker crashes through `onerror` or `messageerror`, or does not answer its seed within the request timeout (5 s by default; the hook then reports `reason: 'error'` and the warning says the worker did not answer), the facade (REQ-542):

1. rejects commands that were in flight at crash time with `[netlab] simulation worker crashed: …`,
2. terminates the old worker,
3. after 100, 200, then 400 ms (the delay doubles with each failure since a worker was last ready), creates a new worker and reseeds it from the latest confirmed topology, state, and play interval,
4. emits the `sandbox:engine-respawned` hook on the main thread when available.

Requests waiting for readiness keep waiting across respawns; they are not rejected. On the fourth failure in a row before any worker becomes ready, the engine logs one `console.warn` (the browser's error message, and that `useMainThread` skips the worker) and runs the worker's runtime on the main thread behind the same message protocol (`inProcessWorker.ts`); waiting requests then complete there. No crash surfaces as an unhandled rejection.

## Loading the worker

`WorkerEngine` loads the worker's code on first use (`startSimulationWorker.ts`, through a dynamic import). In this repository's dev server and demo build it is a separate, code-split module file (REQ-312). In the library build, `vite.config.ts` swaps in `startSimulationWorker.inline.ts`: the worker is bundled as one file (`codeSplitting: false`, `strictExecutionOrder: true`), inlined as a string into a lazily loaded chunk and started from a blob URL (REQ-540). A worker started from `new URL('./worker.entry.ts', import.meta.url)` had been emitted as `/assets/worker.entry-<hash>.js`, a root-absolute URL that a consumer's site does not serve, so every consumer's worker crashed. The server-app sandbox's worker is inlined the same way (`startSandboxWorker.ts`).

A host whose Content-Security-Policy blocks `blob:` workers gets the main-thread fallback after the bounded respawns, or can skip the worker with `useMainThread` on `SimulationProvider`, `TopologyEditor` or `NetlabApp` (REQ-543).

## Sandbox Branches

`BranchedSimulationEngine` owns separate facade instances for baseline and what-if branches. Alpha mode keeps only the what-if engine alive. Beta mode creates both branches from the same snapshot. Returning to alpha disposes the baseline branch.

## Determinism

Worker and fallback execution must produce structurally equal snapshots for the same topology, initial state, parameters, and edit sequence. The property tests compare `fromEngine()` outputs with `snapshotEquals()` and exclude snapshot ids and annotation metadata according to the existing snapshot contract.

## Validation

This work is complete only when these gates have fresh evidence:

- Protocol validator unit tests.
- Worker dispatcher tests with a fake worker global.
- `MainThreadEngine` and `WorkerEngine` proxy tests.
- Thread-equivalence property tests.
- Focused sandbox branch lifecycle tests.
- Browser e2e coverage that exercises a real worker path.
- `npm run typecheck -- --pretty false`.
- `npm run lint`.

Current measurements:

- `scripts/bench-worker.mjs` on `/simulation/step` with `RUNS=2` measured `p50Ms`/`p95Ms` at 133.8ms against the 1000ms smoke target.
- Vite build emits `dist/netlab.es.js` at 88.63 kB gzip.
- The worker chunk gzips to 27,100 bytes, which is above the original 25 kB target and should be tightened in a follow-up size pass.
- `size-limit` still fails on the existing 90.6 kB limit because its esbuild IIFE analysis includes the worker/import-meta path differently from the Vite library output.
