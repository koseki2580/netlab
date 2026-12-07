# Topology Editor — Specification

> **Status**: ✅ Implemented

## Purpose

`TopologyEditor` is an interactive React component that enables users to visually build and edit network topologies. It extends the existing read-only `NetlabProvider` + `NetlabCanvas` stack with full CRUD operations on nodes and edges, per-node property editing, and undo/redo history.

**Out of scope for v1:**

- Area (network zone) editing
- Full simulation controls inside the editor: the toolbar's **Run** button sends one packet between two addressable hosts (preferring the selected device as the source) and the sidebar's history tab shows what happened; there is no step-through or packet-type choice
- Drag-and-drop from external palette

---

## Component API

```typescript
interface TopologyEditorProps {
  initialTopology?: EditorTopology; // nodes + edges to start with (default: empty)
  onTopologyChange?: (topology: EditorTopology) => void;
  layers?: readonly LayerId[]; // scope the editor to these layers, e.g. ['l4'] (default: every layer)
  engine?: GraphEngine; // canvas engine (default: MaxGraphEngine, lazy-loaded)
  style?: React.CSSProperties;
  className?: string;
}

// GraphEngine = React.ComponentType<GraphEngineProps> (src/editor/engine/types.ts; not exported
// from the package root — MaxGraphEngine is the exported implementation)

interface EditorTopology {
  nodes: NetlabNode[];
  edges: NetlabEdge[];
}
```

### Usage Example

```tsx
import { TopologyEditor } from '@koseki2580/netlab';

function App() {
  const [topology, setTopology] = useState<EditorTopology>({ nodes: [], edges: [] });
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <TopologyEditor initialTopology={topology} onTopologyChange={setTopology} />
    </div>
  );
}
```

---

## Component Tree

```
TopologyEditorProvider  (TopologyEditorContext — state + mutations)
  └─ NetlabThemeScope    (--netlab-* tokens; flex column, width/height 100%)
       └─ NetlabProvider     (NetlabContext — computed route tables)
            └─ SimulationProvider  (runs from the toolbar's Run button)
                 ├─ EditorToolbar  (add devices, Undo / Redo, EditorRunButton)
                 └─ div (flex row)
                      ├─ LayerPalette  (place elements per layer; toggle layer visibility)
                      ├─ div.canvas-area (flex:1, position:relative)
                      │    ├─ NetlabUIContext.Provider (selectedNodeId from editor state)
                      │    │    └─ MaxGraphEngine [key=reactFlowKey] (lazy-loaded; the `engine` prop)
                      │    │         └─ MaxGraphEngineInner
                      │    │              └─ maxGraph Graph (one graph layer per LayerId)
                      │    │                   └─ device vertices (HTML-string labels from
                      │    │                      maxGraphNodeLabel, not the React node components)
                      │    └─ connect hint / refusal message overlay
                      └─ EditorSidebar  (tabs: node | validation | history)
                           ├─ node:       NodeEditorPanel (docked)
                           ├─ validation: ValidationPanel (docked, with device checks and fixes)
                           └─ history:    PacketHistoryPanel (traces from the last run)
```

---

## State Management

### `TopologyEditorState`

```typescript
interface TopologyEditorState {
  topology: EditorTopology;
  past: HistoryEntry[]; // max 50 entries
  future: HistoryEntry[];
  reactFlowKey: number; // incremented on undo/redo to remount the canvas engine (name predates maxGraph)
  selectedNodeId: string | null;
}

interface HistoryEntry {
  topology: EditorTopology;
}
```

### Reducer Actions

| Action                         | History effect                                 | `reactFlowKey` |
| ------------------------------ | ---------------------------------------------- | -------------- |
| `COMMIT { topology }`          | Push current → `past` (cap 50), clear `future` | unchanged      |
| `UNDO`                         | Pop `past` → current, current → `future`       | +1             |
| `REDO`                         | Pop `future` → current, current → `past`       | +1             |
| `UPDATE_POSITIONS { updates }` | None — patches positions in-place              | unchanged      |
| `SET_SELECTED { nodeId }`      | None                                           | unchanged      |

### Why `UPDATE_POSITIONS` bypasses history

When the user drags a node, maxGraph reports the final position once, when the drag ends (`CELLS_MOVED` → `onNodesMoved`). Positions are deliberately kept out of the undo stack so that undo steps through structural edits rather than layout tweaks: the final position is synced directly to canonical state without pushing to `past`. The user can still undo node _creation_, but not the precise final resting position of a drag.

### Why `reactFlowKey` forces remount on undo/redo

The field keeps its name from the earlier React Flow engine. The editor passes it as the `key` of the canvas engine, so for UNDO/REDO incrementing `reactFlowKey` causes React to unmount and remount `MaxGraphEngine`, which creates a fresh maxGraph `Graph` and frames the restored topology again (the `fit` plugin's `fitCenter`).

The maxGraph engine keeps no local copy of nodes or edges: for every change of its `nodes`/`edges` props — including normal COMMIT operations (addNode, deleteNode, addEdge, deleteEdge, updateNodeData) — it redraws its cells from the props (`syncCells`). Normal commits therefore show up immediately without a remount (and without a viewport reset).

---

## Interactions

### Adding Nodes

Toolbar buttons: **[+ Router] [+ Switch] [+ Client] [+ Server]**

Each button creates a node with default data at a randomized position (`x: 200±200, y: 200±200`) and commits to history.

Default node data by role:

| Role   | layerId | Default data                              |
| ------ | ------- | ----------------------------------------- |
| router | l3      | `interfaces: [], staticRoutes: []`        |
| switch | l2      | `ports: [fa0/0, fa0/1]` (2 default ports) |
| client | l7      | `ip: undefined, mac: undefined`           |
| server | l7      | `ip: undefined, mac: undefined`           |

### Connecting Nodes

Hover a device to show its connection point (a dot with a plus on its right edge), then drag from it onto another device. Connection validation uses `validateConnection()`:

- **Blocked**: self-loops, duplicate edges, handle reuse, and endpoint↔endpoint links (`client` / `server`)
- **Warn-only**: subnet mismatch and missing IP configuration
- Invalid connections still appear on the canvas (styled red) but are blocked during drag via `isValidConnection`.

### Deleting Nodes and Edges

1. Click to select a node or edge (maxGraph selection highlight)
2. Press `Delete` or `Backspace`
3. All selected nodes are removed; their connected edges are automatically removed too
4. All selected edges are removed

The engine does not delete cells itself. A custom `window keydown` handler (`wireDelete`, ignored while typing in an input, textarea or contenteditable element) reports each selected cell to the editor through `onDeleteNode` / `onDeleteEdge`, and the editor commits the removal.

### Editing Node Properties

Click any node → `NodeEditorPanel` opens on the right side.

**Common fields (all roles):**

- Label — text input, committed on blur

**client / server:**

- IP address — text input, committed on blur
- MAC address — text input, committed on blur

**router:**

- Interface list: each interface shows name, IP/prefix (`10.0.0.1/24`), MAC
- [+ Add Interface] — adds a default interface immediately (commits to history)
- [×] per interface — removes that interface (commits to history)
- Interface field edits committed on blur

**switch:**

- Port list: each port shows name and MAC
- [+ Add Port] — adds a default port immediately (commits to history)
- [×] per port — removes that port (commits to history)
- Port field edits committed on blur

**Delete node** button at the bottom of the panel removes the node and its edges.

`Escape` key closes the panel (sets `selectedNodeId` to null).

### Undo / Redo

- **[↩ Undo]** button — disabled (`opacity: 0.5`) when no history
- **[↪ Redo]** button — disabled when no future
- Keyboard: `Ctrl+Z` / `Cmd+Z` undoes; `Ctrl+Y` / `Cmd+Y` or `Cmd+Shift+Z` (also `Ctrl+Shift+Z`) redoes. The shortcuts apply while focus is inside the editor (or on the page body) and are ignored while typing in an input, textarea, select or contenteditable element.

---

## Node ID Generation

Format: `${role}-${Date.now().toString(36)}`

Examples: `router-lz8k9a`, `switch-lz8kbc`, `client-lz8kce`

Sufficient uniqueness for a single-session editor. No UUID dependency.

## MAC Address Generation

Locally-administered MACs: `02:00:XX:XX:XX:XX` where the last 3 octets are random.

---

## Keyboard Shortcuts

| Key                          | Action                                |
| ---------------------------- | ------------------------------------- |
| Delete / Backspace           | Delete selected nodes and edges       |
| Escape                       | Close NodeEditorPanel (deselect node) |
| Ctrl/Cmd+Z                   | Undo                                  |
| Ctrl/Cmd+Y, Ctrl/Cmd+Shift+Z | Redo                                  |

---

## Export Surface

```typescript
// From '@koseki2580/netlab'
export { TopologyEditor } from './editor/components/TopologyEditor';
export type { TopologyEditorProps } from './editor/components/TopologyEditor';
export type { EditorTopology } from './editor/types';
export { useTopologyEditorContext } from './editor/context/TopologyEditorContext';
export {
  createRouterNode,
  createSwitchNode,
  createClientNode,
  createServerNode,
} from './editor/utils/nodeFactory';
```

---

## Known Limitations (v1)

1. **No area editing** — areas are not displayed or editable in the editor canvas
2. **Undo does not restore drag positions** — drag stop is not in history
3. **Viewport resets on undo/redo** — the `reactFlowKey` increment remounts the engine, which frames the topology again (normal add/delete does not reset viewport)
4. **Shortcuts are focus-scoped** — Ctrl/Cmd+Z and Ctrl/Cmd+Y only act while focus is inside the editor or on the page body
5. **No node type validation on import** — `initialTopology` is trusted as-is
