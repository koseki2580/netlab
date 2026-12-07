# Architecture

> **Status**: ✅ Implemented

## Layer Diagram

```
┌─────────────────────────────────────────────────────┐
│  Consumer Application                               │
│  (registerLayerPlugin, installFetchInterceptor)     │
└────────────────────┬────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────┐
│  NetlabProvider                                     │
│  ├─ HookEngine  (middleware chain)                  │
│  ├─ ProtocolRegistry  (route resolution)            │
│  └─ NetlabContext  (topology, routeTable, areas)    │
└────────────────────┬────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────┐
│  SimulationEngine (facade)                          │
│  ├─ ForwardingPipeline   (routing, ARP, ICMP loop)  │
│  ├─ ServiceOrchestrator (DHCP, DNS, NAT, ACL state) │
│  └─ TraceRecorder       (trace snapshots, PCAP)     │
└────────────────────┬────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────┐
│  NetlabCanvas  (maxGraph canvas, lazily loaded)     │
│  ├─ LayerRegistry.getAllNodeTypes()                  │
│  ├─ AreaBackground nodes (zIndex: -1)               │
│  ├─ NetlabUIContext  (selection + area highlight)    │
│  └─ NodeDetailPanel  (overlay, zIndex: 200)         │
└────────────────────┬────────────────────────────────┘
                     │
         ┌───────────┴───────────┐
         ▼                       ▼
┌────────────────┐   ┌──────────────────────┐
│  LayerRegistry │   │  ProtocolRegistry    │
│  l1 plugin     │   │  static (AD=1)       │
│  l2 plugin ✓   │   │  ospf   (AD=110)     │
│  l3 plugin ✓   │   │  bgp    (AD=20/200)  │
│  l4 plugin     │   │  rip    (AD=120)     │
│  l7 plugin     │   └──────────────────────┘
└────────────────┘
```

## Data Flow: Sending a Packet

```
SimulationEngine.send(packet)
  ├─ ServiceOrchestrator.simulateDhcp()/simulateDns()
  ├─ SimulationEngine.tcpConnect()/tcpDisconnect()
  │    └─ ServiceOrchestrator.simulateTcpConnect()/simulateTcpDisconnect()
  ├─ ForwardingPipeline.precompute()        → the whole trace, hop by hop
  │    ├─ SwitchForwarder.receive()   → 'forward' | 'deliver'
  │    └─ RouterForwarder.receive()  → 'forward' | 'deliver' | 'drop'
  └─ TraceRecorder.appendTrace()/exportPcap()

SimulationEngine.step()                     (playback)
  └─ HookEmitter.emitForHop(hop)
       └─ HookEngine.emit('packet:create' | 'packet:forward' | 'packet:deliver' | 'packet:drop')
```

Hooks fire as playback reaches each hop, not while the trace is computed. `switch:learn`,
`router:lookup`, `tcp:congestion`, `fetch:intercept` and `fetch:respond` are reserved: the built-in simulation
does not emit them (see [Hook System](hooks.md)).

## Key Design Decisions

### Pure TypeScript Simulation Core

`SimulationEngine`, `ForwardingPipeline`, `ServiceOrchestrator`, `TraceRecorder`,
`SwitchForwarder`, `RouterForwarder`, and all routing protocols have zero React
dependencies. This enables unit testing without a DOM and clean separation from the render cycle.

### SimulationEngine Is a Thin Facade

`SimulationEngine` now owns playback state and selection state only.
Forwarding and packet mutation live in `ForwardingPipeline`, runtime service state lives in
`ServiceOrchestrator`, and trace/snapshot export logic lives in `TraceRecorder`.
The engine composes `TraceCoordinator` (DHCP/DNS-aware send preparation, PMTU observation,
path-MTU cache ownership) and `HookEmitter` (per-hop hook fan-out) — both are replaceable for testing.

### Forwarders Own Next-Hop Selection

Transit forwarding is protocol-driven:

- `RouterForwarder` returns the definitive next-hop node, traversed edge, selected route, and egress interface
- `SwitchForwarder` returns the definitive next-hop node and traversed edge, including deterministic handling of unknown unicast on shared LAN demos
- `ForwardingPipeline` executes those decisions and no longer performs a second router LPM or switch-path search for transit hops

### Forwarding Loop Stages

The per-hop work inside `ForwardingLoop.run()` is split into eleven single-purpose stage functions under
[src/simulation/pipeline/dispatch/stages/](../../src/simulation/pipeline/dispatch/stages/). Each stage has the
contract `(LoopContext) => StageResult` (or `Promise<StageResult>`) and returns one of:

- `{ kind: 'continue', ctx }` — proceed to the next stage with possibly mutated context
- `{ kind: 'break', stepCounter }` — terminate the hop loop (drop / deliver)
- `{ kind: 'return', value }` — short-circuit the entire `run()` (fragmentation recurses into a fresh run)

`stages/_shared.ts` owns the `LoopContext` shape, `StageResult` union, and small helpers (`appendHop`,
`appendDropHop`, `requireNode`, …). Stages depend only on `_shared.ts` and external utilities — never on
each other — to keep the import graph acyclic. `forwardingStages.ts` is now a coordinator that re-exports
the stage functions and shared symbols; `ForwardingLoop.run()` is the only orderer of the eleven calls
(`preflight → deliverToSelf → ingressInterface → routerPreRouting → forwarderDispatch → routerPostRouting →
arpInjection → egressFraming → observability → linkQos → forwardCommit`).

### Module-Level Singletons for Registries

`layerRegistry` and `protocolRegistry` are module-level singletons.
Importers always receive the same instance due to Node/bundler module caching.
Side-effect imports (`import '@koseki2580/netlab/layers/l2-datalink'`) auto-register plugins.

### Admin Distance Resolution

When multiple routing protocols provide routes to the same destination on the same router,
`ProtocolRegistry.resolveRouteTable()` picks the winner by lowest `adminDistance`, then lowest `metric`.
See [routing/index.md](./routing/index.md).

### Koa-style Hook Middleware

Hooks use the same `compose()` pattern as Koa.js: each handler receives `(ctx, next)` and must call
`next()` to continue the chain. Handlers that don't call `next()` short-circuit the pipeline.
See [hooks.md](./hooks.md).

### Layer nodeTypes Isolation

Each layer plugin contributes its own `NodeTypes` object. These are merged once via
`LayerRegistry.getAllNodeTypes()` and passed to the canvas engine. This avoids per-render object
creation that would make the engine redraw every device.

### Separation of Simulation and UI Contexts

`NetlabContext` (provided by `NetlabProvider`) carries simulation data: topology, route tables, hook engine.
`NetlabUIContext` (provided by `NetlabCanvas`) carries view-only state: the selected node/edge IDs and
the currently highlighted network area ID.

Keeping them separate ensures node components can trigger the detail panel without coupling to the simulation
layer, and simulation logic never depends on display state.

### Local Canvas State for Interactivity

`NetlabCanvas` seeds `useNodesState`/`useEdgesState` from the topology on first render, then owns those
arrays independently. Drag operations and new connections modify only the local canvas state and are never
written back to `NetlabProvider`. This keeps the simulation topology immutable and predictable while giving
users a freely editable canvas.
