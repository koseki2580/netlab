# UI Interaction

> **Status**: ✅ Implemented

This document describes the visual design system for network node components and the interactive features of `NetlabCanvas`.

---

## Node Display Design

All network device nodes use a compact icon-centric card layout:

```
┌──────────────┐
│              │
│  [SVG Icon]  │  40×40 px inline SVG
│              │
│    Label     │  device label (monospace, 11px)
└──────────────┘
```

Cards are `80px` wide with `12px 8px` padding. Metadata (IP addresses, interfaces, ports) is **not** shown inline on the card. It is accessible via the [Node Detail Panel](#node-detail-panel).

### Icon Designs

Each device type has a unique inline SVG icon:

| Device | Icon Description                                  | Accent Color           |
| ------ | ------------------------------------------------- | ---------------------- |
| Router | Circle with 4 directional arrows + center dot     | `#4ade80` (green)      |
| Switch | Chassis rectangle with port slots and status LEDs | `#60a5fa` (blue)       |
| Client | Laptop outline (screen + base)                    | `#7dd3fc` (light blue) |
| Server | Rack chassis with drive bays + status LEDs        | `#4ade80` (green)      |

Icons are defined as named components within each node file (e.g. `RouterIcon`, `SwitchIcon`) using no external dependencies.

### Connection Point

maxGraph attaches a link to the device's vertex as a whole, not to anchors inside the card, so the node components draw no per-side handles (`<NodePorts>` renders nothing under the maxGraph engine). When link drawing is enabled, hovering a device shows a single connection point — a filled dot with a plus — on the card's right edge:

```
[NODE CARD] ─(+)   drag the dot to draw a link; drag the card body to move the device
```

A link drawn on the canvas carries `sourceHandle: null` and `targetHandle: null`. On authored edges, `sourceHandle`/`targetHandle` name router interfaces for the simulation; they are not drawing anchors.

---

## Node Detail Panel

`NodeDetailPanel` is a floating panel rendered inside `NetlabCanvas`. It displays the full metadata for the currently selected node (or link).

### Appearance

- Position: full-height panel on the right edge of the canvas (`top: 0, right: 0`, `position: absolute`)
- Width: `420px` by default, resizable from its left edge (drag, or `ArrowLeft` / `ArrowRight` on the focused separator) between `320px` and `640px`
- Dock mode (pin button in the header, persisted in `localStorage` as `netlab_dp_mode`, width as `netlab_dp_width`):
  - `overlay` (default) — translucent `--netlab-bg-panel` background with a blur and drop shadow
  - `pinned` — opaque `--netlab-bg-panel` background
- In either mode, selecting a device that would sit under the panel pans the canvas just enough to bring it clear of the panel
- Narrow viewports (`< 900px`): the dock mode is ignored and the panel is a right-edge drawer (`data-dp-mode="drawer"`, `width: min(420px, 100%)`) over a backdrop (`data-netlab-dp-backdrop`, z-index `200`) that closes the panel on click
- z-index: `201` (`CANVAS_LAYER.devicePanel`, above `RouteTable` and `AreaLegend` at `100`)
- Style: monospace font, `--netlab-*` theme tokens
- Close: click the `✕` button or press `Escape`

### Content by Role

| Role     | Fields Displayed                            |
| -------- | ------------------------------------------- |
| `router` | Per-interface: name, IP/prefix, MAC address |
| `switch` | Per-port: name, MAC address                 |
| `client` | IP address, MAC address (if present)        |
| `server` | IP address, MAC address (if present)        |

### Usage

`NodeDetailPanel` is rendered automatically by `NetlabCanvas`. No manual placement is required:

```tsx
<NetlabProvider topology={topology}>
  <NetlabCanvas /> {/* NodeDetailPanel is included */}
  <RouteTable />
  <AreaLegend />
</NetlabProvider>
```

To open the panel programmatically, use `useNetlabUI()`:

```tsx
import { useNetlabUI } from '@koseki2580/netlab';

function MyComponent() {
  const { setSelectedNodeId } = useNetlabUI();
  // Must be inside NetlabCanvas (which provides NetlabUIContext)
  return <button onClick={() => setSelectedNodeId('router-1')}>Select Router</button>;
}
```

---

## Interactive Canvas

`NetlabCanvas` keeps a mutable local copy of nodes and edges (`useCanvasTopology`, built on netlab's own `useNodesState`/`useEdgesState` helpers) and hands it to the maxGraph engine (`SimulatorMaxGraph`), enabling drag repositioning and edge creation.

### Node Dragging

Nodes can be freely repositioned by dragging. Position changes are stored in the canvas's local React state (initialized from `topology.nodes` on first render). They are **not** written back to the `NetlabProvider` topology or persisted across remounts.

### Drawing Connections

New edges can be drawn by dragging from a device's connection point to another device. Released connections are added to the canvas edge state as `type: 'smoothstep'` edges (maxGraph draws every link as an orthogonal, rounded line).

```
Drag from connection point ──► drop onto another device ──► new smoothstep edge appears
```

#### Connection Validation

Not all connections are topologically meaningful. Netlab enforces the following rule at draw time:

- **Invalid**: both endpoints are L7 devices (`client` or `server`). Direct endpoint-to-endpoint links bypass all network infrastructure (switches and routers) and are not permitted.
- **Valid**: all other role combinations (e.g., client↔switch, router↔router).

During an invalid drag, maxGraph highlights the refused target device in **red** under the pointer. Releasing the drag does not create the edge.

If a topology is loaded that already contains invalid edges (e.g., from an external source), those edges are displayed in **red** to signal the problem without blocking the view.

See [`docs/networking/connection-validation.md`](../networking/connection-validation.md) for the full rule matrix and implementation details.

### State Initialization

On mount, canvas state is seeded from the topology passed to `NetlabProvider`:

| Canvas state | Seeded from                                   |
| ------------ | --------------------------------------------- |
| `nodes`      | `[...areasToNodes(areas), ...topology.nodes]` |
| `edges`      | `topology.edges`                              |

If `topology` changes after mount (e.g. a new node is added externally), an uncontrolled canvas keeps its node state, so the change is **not** shown until the canvas is remounted. Edges are the exception: when the provider's edges change in content, the canvas takes them over, so a link the host removes or marks down is shown as such. A controlled canvas (any of `onNodesChange`, `onEdgesChange`, `onTopologyChange`) or one with `followTopology` re-syncs nodes and edges on every change.

---

## NetlabUIContext

`NetlabUIContext` is an internal React context scoped to `NetlabCanvas`. It carries canvas-only interaction state, allowing node components and overlays to coordinate selection and highlights without prop drilling.

```typescript
interface NetlabUIContextValue {
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedEdgeId?: string | null;
  setSelectedEdgeId?: (id: string | null) => void;
  highlightedAreaId: string | null;
  setHighlightedAreaId: (id: string | null) => void;
}
```

Access it via `useNetlabUI()`:

```typescript
import { useNetlabUI } from '@koseki2580/netlab';

const { selectedNodeId, setSelectedNodeId } = useNetlabUI();
```

`useNetlabUI()` throws if called outside a `NetlabCanvas` tree.

### Context Hierarchy

```
NetlabProvider  (NetlabContext — simulation data)
  └─ NetlabCanvas
       └─ NetlabUIContext.Provider  (UI interaction state)
            ├─ <SimulatorMaxGraph>      (maxGraph Graph; devices portaled into cell labels)
            │    ├─ AreaBackground nodes  (read highlightedAreaId)
            │    └─ node components       (read useNetlabUI)
            ├─ <NodeDetailPanel>          (read useNetlabUI + useNetlabContext)
            └─ <AreaLegend>               (toggles highlightedAreaId)
```

Simulation context (`NetlabContext`) and UI context (`NetlabUIContext`) are intentionally separate. View state does not pollute the simulation layer.

---

## Overlay Panel Z-Index Reference

| Component                                         | Position                                    | z-index |
| ------------------------------------------------- | ------------------------------------------- | ------- |
| `NodeDetailPanel`                                 | `right: 0, top: 0` (full height)            | `201`   |
| `RouteTable`                                      | `right: 12, top: 12`                        | `100`   |
| `AreaLegend`                                      | `left: 12, bottom: 20`                      | `100`   |
| `MaxGraphControls`                                | bottom-right (above the minimap when shown) | `2`     |
| Minimap (maxGraph `Outline`, canvas ≥ 400px tall) | `right: 8, bottom: 8`                       | `2`     |
