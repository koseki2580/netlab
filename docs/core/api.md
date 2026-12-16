# Public API

> **Status**: ✅ Implemented

The root `@koseki2580/netlab` package is the facade for React components, contexts, registries, shared types,
and core utilities. Concrete layer and protocol implementations live behind explicit subpath
imports so consumers can opt into only the OSI stacks they use.

If you compose the lower-level primitives directly, you must register the built-in layer plugins via
the published side-effect imports:

```typescript
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l4-transport';
import '@koseki2580/netlab/layers/l7-application';
```

Layer imports are intentionally side-effectful. Importing `@koseki2580/netlab` alone does not register built-in
layers or routing protocols; importing `@koseki2580/netlab/layers/l3-network`, for example, registers the L3
plugin and the built-in routing protocols.

| Import path                                | Runtime contract                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `@koseki2580/netlab`                       | Facade components, contexts, registries, shared types, and core utilities         |
| `@koseki2580/netlab/layers/l1-physical`    | Registers L1 devices and exports physical/wireless helpers                        |
| `@koseki2580/netlab/layers/l2-datalink`    | Registers L2 devices and exports switching, STP, VLAN, and LACP helpers           |
| `@koseki2580/netlab/layers/l3-network`     | Registers L3 devices and exports routing, NAT, HA, tunneling, and routing helpers |
| `@koseki2580/netlab/layers/l4-transport`   | Registers L4 and exports TCP, UDP, and QUIC helpers                               |
| `@koseki2580/netlab/layers/l7-application` | Registers L7 devices and exports HTTP/2 and HTTP/3 helpers                        |
| `@koseki2580/netlab/protocols/tls`         | Exports TLS orchestration helpers without registering a layer                     |
| `@koseki2580/netlab/protocols/quic`        | Exports QUIC helpers without registering a layer                                  |
| `@koseki2580/netlab/protocols/http2`       | Exports HTTP/2 helpers without registering a layer                                |
| `@koseki2580/netlab/protocols/http3`       | Exports HTTP/3 helpers without registering a layer                                |

`installFetchInterceptor()` is intentionally excluded from this page's runnable examples because it
is still a planned API and is not exported in the current package build.

## Components

### `<NetlabApp>`

High-level embeddable component that internally mounts `<NetlabProvider>` plus
`<SimulationProvider>` when `simulation={true}`. Register the layer plugins you need before
rendering it.

```typescript
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l4-transport';
import '@koseki2580/netlab/layers/l7-application';
import { NetlabApp } from '@koseki2580/netlab';
import type { NetlabAppProps, NetworkTopology } from '@koseki2580/netlab';
```

| Prop                        | Type                   | Notes                                                                       |
| --------------------------- | ---------------------- | --------------------------------------------------------------------------- |
| `topology`                  | `NetworkTopologyInput` | Required; `areas` and `routeTables` may be left out                         |
| `width`                     | `number \| string`     | Defaults to `'100%'`                                                        |
| `height`                    | `number \| string`     | Defaults to `500`                                                           |
| `simulation`                | `boolean`              | Enables toolbar, packet overlay, and simulation context                     |
| `timeline`                  | `boolean`              | Controls the `PacketTimeline` sidebar                                       |
| `routeTable`                | `boolean`              | Controls the `RouteTable` overlay                                           |
| `areaLegend`                | `boolean`              | Controls the `AreaLegend` overlay                                           |
| `theme`                     | `Partial<NetlabTheme>` | Merged with `NETLAB_DARK_THEME`                                             |
| `style`, `className`        | DOM props              | Applied to the outer container                                              |
| `useMainThread`             | `boolean`              | Run the simulation without a worker (e.g. a CSP without `worker-src blob:`) |
| `sandboxEnabled`            | `boolean`              | Turns on the sandbox editing surface                                        |
| `sandboxControlMode`        | `SandboxControlMode`   | Who owns sandbox edits; defaults to `'sandbox-owns'`                        |
| `embedMode`, `parentOrigin` | iframe props           | See [Embedding the sandbox](../deployment/embed-sandbox.md)                 |

### `<NetlabProvider>`

Context provider for topology, computed route tables, and the per-tree `HookEngine`.

```typescript
import { NetlabProvider } from '@koseki2580/netlab';
import type { NetlabProviderProps } from '@koseki2580/netlab';

// Give one of the two:
//   topology: NetworkTopologyInput      (you own it; `areas` and `routeTables` may be left out)
//   defaultTopology: TopologySnapshot   (read once, on the first render)
```

| Prop                                                     | Notes                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| `locale`                                                 | `'en'` or `'ja'`; defaults to an enclosing `I18nProvider`, else `'en'` |
| `sandboxEnabled`, `sandboxControlMode`, `sandboxIntroId` | The sandbox, inside a `SimulationProvider`                             |
| `tutorialId`, `assessmentScenarioId`                     | A registered tutorial, or a scenario's assessment, to run              |
| `onTopologyChange`, `onSandboxEditProposed`              | Sandbox edits reported to you                                          |
| `cryptoProvider`                                         | `'auto'` (default), `'webcrypto'`, `'fake-deterministic'` or your own  |

In development the provider warns on the console about a topology that cannot work: a layer that
is not imported, a link to a device id that does not exist, two devices with one id, a `type` or
`role` netlab does not know (`'Router'` for `'router'`), a router without `interfaces`, and a host
`ip` written with a prefix length.

Use `topology` for parent-owned state. Use `defaultTopology` when you want an initial
snapshot and want `NetlabProvider` to own the internal route-table recomputation.

See [Controlled Topology API](../api/controlled-topology.md) for the controlled workflow.

### `<NetlabCanvas>`

Primary canvas (drawn by maxGraph) for nodes, edges, area backgrounds, and simulation overlays.

```typescript
import { NetlabCanvas } from '@koseki2580/netlab';
import type { NetlabCanvasProps } from '@koseki2580/netlab';

interface NetlabCanvasProps {
  style?: React.CSSProperties;
  className?: string;
  children?: React.ReactNode; // rendered over the canvas (e.g. <AreaLegend />)
  colorMode?: 'light' | 'dark'; // default: NetlabThemeScope's mode, else 'dark'
  viewport?: { x: number; y: number; zoom: number }; // controlled viewport
  onViewportChange?: (viewport: { x: number; y: number; zoom: number }) => void;
  nodeDetailsEditable?: boolean; // default false
  onNodesChange?: (nodes: NetlabNode[]) => void;
  onEdgesChange?: (edges: NetlabEdge[]) => void;
  onTopologyChange?: (topology: TopologySnapshot) => void;
  onNodeSelect?: (nodeId: string | null) => void;
  followTopology?: boolean; // default false
  minimap?: boolean; // default true
  fitViewPadding?: number; // default 0.1
  controls?: boolean; // default true
  interactiveGraph?: boolean; // default true
  showNeighborLookups?: boolean; // default false
}
```

| Prop                            | Behavior                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `viewport` / `onViewportChange` | Drive and observe where the canvas is looking (screen-pixel offset and scale), e.g. to keep two canvases in step.                                                                                                                                                                                                                                               |
| `nodeDetailsEditable`           | Lets the built-in node detail panel edit the selected device; edits are reported through `onTopologyChange` (required for editing to take effect).                                                                                                                                                                                                              |
| `followTopology`                | Re-sync the canvas from the provider topology on every change without edit callbacks — for read-only surfaces driven entirely from outside. Without it, an uncontrolled canvas keeps its initial node state.                                                                                                                                                    |
| `minimap`                       | Show the overview (minimap). It is drawn only when the canvas is at least 400px tall.                                                                                                                                                                                                                                                                           |
| `fitViewPadding`                | Padding kept around the drawing when the canvas first frames it, as a fraction of the canvas.                                                                                                                                                                                                                                                                   |
| `controls`                      | Show the zoom, fit and grid controls.                                                                                                                                                                                                                                                                                                                           |
| `interactiveGraph`              | `false` makes the canvas presentational: no wheel zoom, drag panning, device dragging or link drawing, and devices are not in the tab order. Clicking a device still selects it.                                                                                                                                                                                |
| `showNeighborLookups`           | `true` plays a sent packet's ARP and NDP exchanges as part of its journey when no hop is shown: the packet goes to each asked device and back, waiting about 0.9 s with the question and with the answer, and a flooded copy of the question goes to the device that throws it away. A viewer who prefers reduced motion sees the packet placed where it ended. |

Providing any of the change callbacks switches the canvas into controlled-sync mode.

`onNodeSelect` is a passive observation hook: it fires whenever the canvas's
node selection changes (node click, pane click clearing the selection) and does
not affect selection behavior. Learning surfaces use it to let a learner answer
by clicking a node.

See [Controlled Topology API](../api/controlled-topology.md) and
[UI Interaction](../ui/ui-interaction.md).

### `<NetlabThemeScope>`

Theme wrapper for manual composition of lower-level primitives.

```typescript
import { NetlabThemeScope } from '@koseki2580/netlab';
import type { NetlabThemeScopeProps, NetlabTheme } from '@koseki2580/netlab';

interface NetlabThemeScopeProps {
  theme?: Partial<NetlabTheme>;
  style?: React.CSSProperties;
  className?: string;
  children: React.ReactNode;
}
```

### Supporting Components

| Export                     | Description                                                             |
| -------------------------- | ----------------------------------------------------------------------- |
| `<NodeDetailPanel>`        | Floating overlay for the currently selected node                        |
| `<PreFlightBrief>`         | Pre-flight scenario brief overlay (goal / prereqs / watch-points)       |
| `<RouteTable>`             | Debug/teaching overlay showing resolved routes                          |
| `<AreaLegend>`             | Legend for configured network areas                                     |
| `<ResizableSidebar>`       | Generic right-side drag-resizable panel                                 |
| `<FailureTogglePanel>`     | Interactive node/edge/interface failure toggles                         |
| `<TopologyEditor>`         | High-level editor UI for adding and wiring nodes                        |
| `<TopologyEditorProvider>` | Editor state provider used by `TopologyEditor` and custom editor shells |
| `<ValidationPanel>`        | Topology-wide validation summary component for editor layouts           |

### Simulation UI Components

These components are auto-rendered by `<NetlabApp>` when `simulation={true}` and can also be
composed manually inside a `NetlabThemeScope` + `NetlabProvider` + `SimulationProvider` tree.

| Component                 | Description                                      |
| ------------------------- | ------------------------------------------------ |
| `<SimulationControls>`    | Toolbar with send/play/pause/step/reset controls |
| `<PacketViewer>`          | Overlay showing the currently animated packet    |
| `<PacketTimeline>`        | Sidebar timeline of traces and hop events        |
| `<HopInspector>`          | Per-hop detail view for the selected trace step  |
| `<NatTableViewer>`        | NAT translation overlay panel                    |
| `<StepControls>`          | UI for step-by-step playback                     |
| `<PacketStructureViewer>` | Byte-level packet inspector                      |
| `<TraceSummary>`          | Compact end-to-end trace summary                 |
| `<TraceSelector>`         | Trace picker for multiple recorded traces        |
| `<SessionList>`           | Session list derived from `SessionTracker`       |
| `<SessionDetail>`         | Detail pane for one selected session             |

## Hooks And Contexts

### Hook Engine

```typescript
import { HookEngine, hookEngine, useNetlabHooks } from '@koseki2580/netlab';
import type { HookFn, HookMap, HookPoint } from '@koseki2580/netlab';
```

| Export             | Type            | Description                                                                                                                                            |
| ------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HookEngine`       | Class           | Register and emit hook handlers with middleware-style `next()` chaining                                                                                |
| `hookEngine`       | Shared instance | Module-level instance; **not** the engine a `NetlabProvider` uses, so it receives no simulation events from a provider (see [Hook System](./hooks.md)) |
| `useNetlabHooks()` | Hook            | Returns `{ on, emit }` bound to the enclosing provider's `HookEngine`; both are stable across renders                                                  |

### Netlab Tree Hooks

```typescript
import { useNetlabContext, useNetlabUI } from '@koseki2580/netlab';
```

| Hook                 | Description                                                                 |
| -------------------- | --------------------------------------------------------------------------- |
| `useNetlabContext()` | Access the enriched topology, route table, areas, and provider `HookEngine` |
| `useNetlabUI()`      | Access canvas UI state for node/edge selection and area highlight overlays  |

### Simulation Context

```typescript
import { SimulationProvider, SimulationContext, useSimulation } from '@koseki2580/netlab';
import type { SimulationProviderProps, SimulationContextValue } from '@koseki2580/netlab';
```

| Export               | Type          | Description                                                           |
| -------------------- | ------------- | --------------------------------------------------------------------- |
| `SimulationProvider` | Component     | Creates and owns a `SimulationEngine` for the current topology        |
| `SimulationContext`  | React context | Raw context object for advanced composition                           |
| `useSimulation()`    | Hook          | Access engine, state, send helpers, DHCP/DNS helpers, and PCAP export |

`SimulationProvider` must be rendered inside `<NetlabProvider>`.

### Failure Context

```typescript
import {
  FailureProvider,
  FailureContext,
  useFailure,
  useOptionalFailure,
  EMPTY_FAILURE_STATE,
} from '@koseki2580/netlab';
import type { FailureState, FailureContextValue } from '@koseki2580/netlab';
```

| Export                 | Type          | Description                                    |
| ---------------------- | ------------- | ---------------------------------------------- |
| `FailureProvider`      | Component     | Stores node, edge, and interface failure state |
| `FailureContext`       | React context | Raw failure context object                     |
| `useFailure()`         | Hook          | Strict hook that throws outside a provider     |
| `useOptionalFailure()` | Hook          | Nullable variant for optional integration      |
| `EMPTY_FAILURE_STATE`  | Constant      | Default empty failure set                      |

### Session Management

```typescript
import { SessionTracker, SessionProvider, SessionContext, useSession } from '@koseki2580/netlab';
import type {
  NetworkSession,
  SessionPhase,
  SessionStatus,
  SessionEvent,
  SessionProviderProps,
  SessionContextValue,
} from '@koseki2580/netlab';
```

| Export            | Type          | Description                                                      |
| ----------------- | ------------- | ---------------------------------------------------------------- |
| `SessionTracker`  | Class         | Correlates hook events and traces into request/response sessions |
| `SessionProvider` | Component     | React wrapper around `SessionTracker`                            |
| `SessionContext`  | React context | Raw session context object                                       |
| `useSession()`    | Hook          | Access sessions, selection, and trace attachment helpers         |

### Topology Editor Context

```typescript
import { TopologyEditorProvider, useTopologyEditorContext } from '@koseki2580/netlab';
import type {
  TopologyEditorProviderProps,
  TopologyEditorContextValue,
  TopologyEditorProps,
  ValidationPanelProps,
  EditorTopology,
  TopologyEditorState,
  PositionUpdate,
} from '@koseki2580/netlab';
```

| Export                       | Type      | Description                                                            |
| ---------------------------- | --------- | ---------------------------------------------------------------------- |
| `TopologyEditorProvider`     | Component | Provides editor state/history to custom editor shells                  |
| `useTopologyEditorContext()` | Hook      | Access topology mutations, selection, and undo/redo state              |
| `TopologyEditor`             | Component | Opinionated editor built on the provider plus built-in UI              |
| `ValidationPanel`            | Component | Topology validation summary panel for editor shells and custom layouts |

## Classes

### `SimulationEngine`

Pure TypeScript simulation engine used by both the React context and direct integration code.

```typescript
class SimulationEngine {
  subscribe(listener: (state: SimulationState) => void): () => void;
  getState(): SimulationState;
  send(packet: InFlightPacket, failureState?: FailureState): Promise<void>;
  ping(srcNodeId: string, dstIp: string, options?: { ttl?: number }): Promise<PacketTrace>;
  traceroute(srcNodeId: string, dstIp: string, maxHops?: number): Promise<PacketTrace[]>;
  simulateDhcp(
    clientNodeId: string,
    failureState?: FailureState,
    sessionId?: string,
  ): Promise<boolean>;
  simulateDns(
    clientNodeId: string,
    hostname: string,
    failureState?: FailureState,
    sessionId?: string,
  ): Promise<string | null>;
  tcpConnect(
    clientNodeId: string,
    serverNodeId: string,
    srcPort: number,
    dstPort: number,
    failureState?: FailureState,
    sessionId?: string,
  ): Promise<TcpHandshakeResult>;
  tcpDisconnect(connectionId: string, failureState?: FailureState): Promise<TcpTeardownResult>;
  exportPcap(traceId?: string): Uint8Array;
  step(): void;
  play(ms?: number): void;
  pause(): void;
  reset(): void;
  clear(): void;
  clearTraces(): void;
  selectTrace(packetId: string): void;
  selectHop(step: number): void;
  getRuntimeNodeIp(nodeId: string): string | null;
  getDhcpLeaseState(nodeId: string): DhcpLeaseState | null;
  getDnsCache(nodeId: string): DnsCache | null;
  getTcpConnections(): TcpConnection[];
  getTcpConnectionsForNode(nodeId: string): TcpConnection[];
}
```

TCP-specific helpers:

- `tcpConnect()` emits `TCP SYN`, `TCP SYN-ACK`, and `TCP ACK` traces and returns the established runtime connection on success
- `tcpDisconnect()` emits `TCP FIN`, `TCP ACK`, `TCP FIN`, and `TCP ACK` traces and removes the connection only after successful teardown
- `getTcpConnections()` and `getTcpConnectionsForNode()` expose the active TCP runtime tracker used by the educational demo

### `StepSimulationController`

```typescript
import { StepSimulationController } from '@koseki2580/netlab';
import type { StepSimStatus, StepSimState } from '@koseki2580/netlab';
```

Wrapper around `SimulationEngine` that exposes a smaller stepping-oriented interface.

| Method / Property     | Description                                                    |
| --------------------- | -------------------------------------------------------------- |
| `load(packet)`        | Sends a packet into the wrapped engine and prepares step state |
| `nextStep()`          | Advances one hop and returns the new `PacketHop` or `null`     |
| `reset()`             | Resets engine step state                                       |
| `getState()`          | Returns the derived `StepSimState`                             |
| `subscribe(listener)` | Subscribe to derived step-state updates                        |

### L4 Transport Classes And Helpers

```typescript
import {
  TcpStateMachine,
  TcpOrchestrator,
  TcpConnectionTracker,
  buildSynPacket,
  buildSynAckPacket,
  buildAckPacket,
  buildFinPacket,
  buildRstPacket,
  generateISN,
} from '@koseki2580/netlab/layers/l4-transport';
```

| Export                                                                                          | Description                                                                         |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `TcpStateMachine`                                                                               | Pure transition table for the educational 10-state TCP subset                       |
| `TcpOrchestrator`                                                                               | Multi-packet handshake/teardown runner built on the forwarding pipeline abstraction |
| `TcpConnectionTracker`                                                                          | Runtime TCP connection registry keyed by connection ID and 4-tuple                  |
| `buildSynPacket` / `buildSynAckPacket` / `buildAckPacket` / `buildFinPacket` / `buildRstPacket` | Full TCP `InFlightPacket` builders for transport control flows                      |
| `generateISN`                                                                                   | Deterministic initial-sequence-number helper for reproducible traces                |

### Routing Protocol Classes

```typescript
import {
  StaticProtocol,
  staticProtocol,
  OspfProtocol,
  ospfProtocol,
  BgpProtocol,
  bgpProtocol,
  RipProtocol,
  ripProtocol,
} from '@koseki2580/netlab/layers/l3-network';
```

| Export                              | Description                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `StaticProtocol` / `staticProtocol` | Static-route protocol implementation and shared singleton                             |
| `OspfProtocol` / `ospfProtocol`     | Education-focused OSPF SPF implementation over topology adjacency                     |
| `BgpProtocol` / `bgpProtocol`       | Education-focused BGP path-vector implementation with AS_PATH and best-path selection |
| `RipProtocol` / `ripProtocol`       | Education-focused RIP Bellman-Ford implementation with hop-count metric               |

## Registries And Constants

### Layer And Protocol Registries

```typescript
import { registerLayerPlugin, layerRegistry, protocolRegistry } from '@koseki2580/netlab';
```

| Export                        | Description                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `registerLayerPlugin(plugin)` | Recommended entry point for custom layer registration                                                             |
| `layerRegistry`               | Low-level registry with `register()`, `getPlugin()`, `getAllNodeTypes()`, `getForwarder()`, and `list()`          |
| `protocolRegistry`            | Routing registry with `register()`, `unregister()`, `resolveRouteTable()`, `notifyTopologyChange()`, and `list()` |

### ICMP And Routing Constants

```typescript
import { ADMIN_DISTANCES, ICMP_TYPE, ICMP_CODE } from '@koseki2580/netlab';
import type { IcmpType, IcmpCode } from '@koseki2580/netlab';
```

| Export            | Description                                                            |
| ----------------- | ---------------------------------------------------------------------- |
| `ADMIN_DISTANCES` | Built-in routing admin distances for static, eBGP, OSPF, RIP, and iBGP |
| `ICMP_TYPE`       | ICMP message type constants used by `ping()` and `traceroute()`        |
| `ICMP_CODE`       | ICMP code constants including TTL-exceeded                             |

### Scenario Briefs

```typescript
import { getScenarioBrief, PreFlightBrief } from '@koseki2580/netlab';
import type { ScenarioBrief, PreFlightBriefProps } from '@koseki2580/netlab';
```

A scenario may carry an optional `brief` describing its learning goal, prerequisites, timeline
watch-points, and a closing conclusion. When present, `<PreFlightBrief>` renders it as a full
overlay card on a learner's first visit, a compact strip on repeat visits (or for `audience='pro'`),
and a conclusion card on the final step. Dismissal persists to `localStorage['nl_brief_seen_<id>']`.

| Export                 | Description                                                                    |
| ---------------------- | ------------------------------------------------------------------------------ |
| `getScenarioBrief(id)` | Resolves a registered scenario's `brief`, or `undefined` when it has none      |
| `<PreFlightBrief>`     | Renders the brief overlay / strip / conclusion based on `audience` and state   |
| `ScenarioBrief`        | Brief shape: `goal`, optional `est`, `prereq[]`, `watchPoints[]`, `conclusion` |

`<PreFlightBrief>` is mounted by the host inside the simulator's positioned container; pass
`scenarioId`, the resolved `audience`, and `isLastStep` (derived from the timeline). The `onAction`
callback receives the id of a conclusion action button so the host can route it.

### Theming

```typescript
import {
  NETLAB_DARK_THEME,
  NETLAB_LIGHT_THEME,
  themeToVars,
  useNetlabTheme,
} from '@koseki2580/netlab';
import type { NetlabTheme } from '@koseki2580/netlab';
```

| Export               | Description                                                      |
| -------------------- | ---------------------------------------------------------------- |
| `NetlabTheme`        | Theme token interface used by `NetlabApp` and `NetlabThemeScope` |
| `NETLAB_DARK_THEME`  | Default dark palette                                             |
| `NETLAB_LIGHT_THEME` | Built-in light palette                                           |
| `useNetlabTheme()`   | The axes and `colorMode` of the enclosing `NetlabThemeScope`     |
| `themeToVars(theme)` | Converts theme tokens into `--netlab-*` CSS variables            |

## Packet Serialization

```typescript
import { serializePacket, serializeArpFrame } from '@koseki2580/netlab';
import type { LayerTag, AnnotatedField, SerializedPacket } from '@koseki2580/netlab';
```

| Export                     | Description                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `serializePacket(packet)`  | Serializes an `InFlightPacket` into bytes, layer annotations, and named fields     |
| `serializeArpFrame(frame)` | Serializes an `ArpEthernetFrame` for the packet structure viewer                   |
| `LayerTag`                 | Byte-annotation layer tag union (`'L2'`, `'L3'`, `'L4'`, `'L7'`, `'ARP'`, `'raw'`) |
| `AnnotatedField`           | Named byte-range metadata for rendered packet fields                               |
| `SerializedPacket`         | Result object consumed by packet-inspection UI                                     |

## Protocol Packs

Frozen at `apiVersion: 1`. Guide: [Protocol Packs](protocol-packs.md).

```typescript
import {
  defineProtocol,
  mergeLearn,
  deriveLayout,
  createProtocolPackRegistry,
} from '@koseki2580/netlab';
import type { ProtocolDescriptor, ProtocolWire, ProtocolLearn } from '@koseki2580/netlab';
```

| Export                                                                                                                                                      | Description                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `defineProtocol(descriptor)`                                                                                                                                | Validates a descriptor and returns a `ProtocolPack`; errors are `protocol-pack/*`      |
| `PROTOCOL_PACK_API_VERSION`                                                                                                                                 | `1`, the version descriptors state as `apiVersion`                                     |
| `mergeLearn(wire, learn)`                                                                                                                                   | Joins a wire tier and a learn tier into one descriptor                                 |
| `deriveLayout`, `deriveAnnotatedFields`, `deriveTraceLabel`                                                                                                 | Bytes and positions, field-view rows, and the trace label from a wire tier             |
| `deriveGlossary`, `derivePacketLabFieldIds`                                                                                                                 | Glossary entries and packet-lab field ids from a pack                                  |
| `createProtocolPackRegistry()`                                                                                                                              | A registry for run-time packs: refuses duplicate ids and claims, loads lazily once     |
| `protocolPacks`                                                                                                                                             | The built-in packs' index: identity, wire tier, lookup by IP protocol, port, ICMP type |
| `loadLearnTier(id)`                                                                                                                                         | Loads a built-in pack's learn tier once (UI code)                                      |
| `ProtocolDescriptor`, `ProtocolPack`, `ProtocolWire`, `ProtocolLearn`, `ProtocolIdentity`, `ProtocolNumbers`, `WireField`, `HeaderField`, `HeaderValues`, … | The descriptor, tier and registry types                                                |

## Utilities

```typescript
import {
  isInSubnet,
  parseCidr,
  isInSameSubnet,
  deriveDeterministicMac,
  extractHostname,
  isIpAddress,
  encodeTopology,
  decodeTopology,
  isValidConnection,
  isValidConnectionBetweenNodes,
  isValidEdge,
  validateConnection,
  validateTopology,
} from '@koseki2580/netlab';
import type {
  ValidationResult,
  ValidationError,
  ValidationWarning,
  TopologyValidationResult,
} from '@koseki2580/netlab';
```

### CIDR Utilities

| Function                       | Signature                                              | Description                                        |
| ------------------------------ | ------------------------------------------------------ | -------------------------------------------------- |
| `parseCidr(cidr)`              | `(cidr: string) => { prefix: string; length: number }` | Splits a CIDR string into prefix and prefix length |
| `isInSubnet(ip, cidr)`         | `(ip: string, cidr: string) => boolean`                | Checks IPv4 membership in a CIDR                   |
| `isInSameSubnet(cidr1, cidr2)` | `(cidr1: string, cidr2: string) => boolean`            | Compares network addresses for equal-length CIDRs  |

### Network Utilities

| Function                         | Description                                                     |
| -------------------------------- | --------------------------------------------------------------- |
| `deriveDeterministicMac(nodeId)` | Stable locally-administered MAC derived from a string seed      |
| `extractHostname(url)`           | Hostname extraction helper that returns `null` for invalid URLs |
| `isIpAddress(value)`             | Lightweight IPv4 string check                                   |

### Topology URL Utilities

| Function                   | Description                                                       |
| -------------------------- | ----------------------------------------------------------------- |
| `encodeTopology(topology)` | Encodes a `TopologySnapshot` into `?topo=<base64url>`             |
| `decodeTopology(search)`   | Decodes `window.location.search` into a `NetworkTopology \| null` |

### Connection Validation

| Function                                                                             | Description                                                                    |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `validateConnection(nodes, edges, sourceId, targetId, sourceHandle?, targetHandle?)` | Returns full `ValidationResult` with errors and warnings                       |
| `validateTopology(nodes, edges)`                                                     | Returns `TopologyValidationResult` with per-edge results and aggregated counts |
| `isValidConnection(sourceRole, targetRole)`                                          | Fast role-level compatibility check                                            |
| `isValidConnectionBetweenNodes(nodes, sourceId, targetId)`                           | Convenience wrapper that looks up node roles                                   |
| `isValidEdge(nodes, edge)`                                                           | Convenience wrapper for existing edges                                         |

`TopologyValidationResult` contains:

- `valid`: `true` when the topology has no blocking validation errors
- `edgeResults`: `Map<edgeId, ValidationResult>` for per-edge lookup
- `errorCount` / `warningCount`: aggregated totals for badges and health summaries

## Node Factory Utilities

```typescript
import {
  createRouterNode,
  createSwitchNode,
  createClientNode,
  createServerNode,
  randomPosition,
} from '@koseki2580/netlab';
```

| Function                      | Description                                                   |
| ----------------------------- | ------------------------------------------------------------- |
| `createRouterNode(position?)` | Creates a router node with empty interfaces and static routes |
| `createSwitchNode(position?)` | Creates a switch node with default ports                      |
| `createClientNode(position?)` | Creates a client endpoint node                                |
| `createServerNode(position?)` | Creates a server endpoint node                                |
| `randomPosition()`            | Returns a slightly randomized `{ x, y }` editor placement     |

## Types

All type exports are also available from the root package:

### App, Theme, And Provider Types

```typescript
import type {
  NetlabAppProps,
  NetlabTheme,
  NetlabThemeScopeProps,
  NetlabProviderProps,
  NetlabCanvasProps,
  ResizableSidebarProps,
  TopologyEditorProps,
  TopologyEditorProviderProps,
  TopologyEditorContextValue,
} from '@koseki2580/netlab';
```

### Simulation, Failure, Session, And Stepping Types

```typescript
import type {
  FailureState,
  FailureContextValue,
  PacketHop,
  PacketTrace,
  SimulationStatus,
  SimulationState,
  RoutingDecision,
  RoutingCandidate,
  NatTranslation,
  SimulationProviderProps,
  SimulationContextValue,
  NetworkSession,
  SessionPhase,
  SessionStatus,
  SessionEvent,
  SessionProviderProps,
  SessionContextValue,
  StepSimStatus,
  StepSimState,
} from '@koseki2580/netlab';
```

### Packet And Protocol Payload Types

```typescript
import type {
  TcpFlags,
  TcpState,
  TcpEvent,
  TcpConnection,
  TcpTransitionResult,
  TcpAction,
  TcpFourTuple,
  TcpHandshakeResult,
  TcpTeardownResult,
  TcpPacketOptions,
  RawPayload,
  HttpMessage,
  DhcpOptions,
  DhcpMessage,
  DnsQuestion,
  DnsRecord,
  DnsMessage,
  IcmpMessage,
  TcpSegment,
  UdpDatagram,
  IpPacket,
  EthernetFrame,
  ArpPacket,
  ArpEthernetFrame,
  Packet,
  InFlightPacket,
  IcmpType,
  IcmpCode,
} from '@koseki2580/netlab';
```

This group now also includes the teaching-oriented TCP state-machine and handshake result types
used by the new L4 transport APIs.

### Layer, Routing, Topology, NAT, ACL, And Area Types

```typescript
import type {
  LayerId,
  ForwardContext,
  ForwardDecision,
  Forwarder,
  ForwarderFactory,
  LayerPlugin,
  Neighbor,
  ProtocolName,
  RouteEntry,
  TopologyChangeEvent,
  RoutingProtocol,
  StaticRouteConfig,
  PortForwardingRule,
  RouterInterface,
  NatType,
  NatEntry,
  NatTable,
  AclAction,
  AclProtocol,
  AclPortRange,
  AclRule,
  AclMatchInfo,
  ConnState,
  ConnTrackEntry,
  ConnTrackTable,
  AreaType,
  AreaVisualConfig,
  NetworkArea,
  NetlabNodeData,
  VlanConfig,
  SwitchPort,
  NetlabNode,
  NetlabEdge,
  NetworkTopology,
  TopologySnapshot,
  EditorTopology,
  TopologyEditorState,
  PositionUpdate,
} from '@koseki2580/netlab';
```

### Services, Hooks, Validation, And Serialization Types

```typescript
import type {
  DhcpServerConfig,
  DhcpClientConfig,
  DnsZoneEntry,
  DnsServerConfig,
  DhcpLeaseState,
  DnsCacheEntry,
  DnsCache,
  HookFn,
  HookMap,
  HookPoint,
  ValidationResult,
  ValidationError,
  ValidationWarning,
  LayerTag,
  AnnotatedField,
  SerializedPacket,
} from '@koseki2580/netlab';
```
