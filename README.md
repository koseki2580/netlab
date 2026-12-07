# netlab

Browser-based network visualization library with OSI layer simulation, for React, drawn with [maxGraph](https://github.com/maxGraph/maxGraph).

**[Live Demo](https://koseki2580.github.io/netlab/)**

## Features

- Interactive network topology canvas powered by maxGraph
- OSI layer plugin architecture (L1–L7)
- Routing protocol simulation: Static, OSPF, RIP, BGP
- Packet forwarding simulation with TTL handling and longest-prefix matching
- Network area visualization (private/public subnets)
- Extensible hook engine for observing packet events
- Built-in controls: route table overlay, area legend

## Installation

```bash
npm install @koseki2580/netlab
```

**Peer dependencies** (install separately):

```bash
npm install react react-dom
```

## Quick Start

Register the layer plugins you want to use, then wrap your topology in `NetlabProvider` and render `NetlabCanvas`.

```tsx
// 1. Register layer plugins (do this once at app entry point)
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l7-application';

// 2. Import components and types
import {
  NetlabThemeScope,
  NetlabProvider,
  NetlabCanvas,
  RouteTable,
  AreaLegend,
} from '@koseki2580/netlab';
import '@koseki2580/netlab/netlab.css';
import type { NetworkTopology } from '@koseki2580/netlab';

// 3. Define your topology
const topology: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 60, y: 170 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 300, y: 170 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '0.0.0.0/0', nextHop: '203.0.113.1' },
        ],
      },
    },
  ],
  edges: [{ id: 'e1', source: 'client-1', target: 'router-1', type: 'smoothstep' }],
  areas: [],
  routeTables: new Map(),
};

// 4. Render
export default function App() {
  return (
    // The theme scope supplies the colours every component draws with.
    <NetlabThemeScope>
      {/* position: relative — RouteTable and AreaLegend are placed inside it */}
      <div style={{ position: 'relative', width: '100%', height: '100vh' }}>
        <NetlabProvider topology={topology}>
          <NetlabCanvas />
          <RouteTable />
          <AreaLegend />
        </NetlabProvider>
      </div>
    </NetlabThemeScope>
  );
}
```

Without `NetlabThemeScope` the components render, but with no colours. `netlab.css`
holds the link animations and panel resize handles.

## Network Areas

Group nodes into named subnets with visual backgrounds.

```tsx
import type { NetworkArea, NetworkTopology } from '@koseki2580/netlab';

const areas: NetworkArea[] = [
  {
    id: 'private',
    name: 'Private Network',
    type: 'private',
    subnet: '10.0.0.0/24',
    devices: ['client-1', 'switch-1'],
    visualConfig: { x: 20, y: 40, width: 380, height: 340 },
  },
];

const topology: NetworkTopology = {
  // ...nodes, edges...
  areas,
  routeTables: new Map(),
};
```

## Routing Protocols

Register one or more routing protocols with the `ProtocolRegistry`. Routes are computed automatically when the topology changes.

```tsx
import { protocolRegistry } from '@koseki2580/netlab';
import { staticProtocol, ospfProtocol } from '@koseki2580/netlab/layers/l3-network';

// Register protocols at startup
protocolRegistry.register(staticProtocol);
protocolRegistry.register(ospfProtocol);
```

### Static routes

Define routes directly on router nodes via `staticRoutes`:

```ts
staticRoutes: [
  { destination: '10.0.0.0/24', nextHop: 'direct' }, // connected network
  { destination: '0.0.0.0/0', nextHop: '203.0.113.1' }, // default route
  { destination: '192.168.0.0/24', nextHop: '10.0.0.254', metric: 10 },
];
```

| Field         | Description                                               |
| ------------- | --------------------------------------------------------- |
| `destination` | CIDR notation (e.g. `10.0.0.0/24`)                        |
| `nextHop`     | Next-hop IP address, or `"direct"` for connected networks |
| `metric`      | Optional metric (default `0`)                             |

## Hook Engine

Observe or intercept packet events with `useNetlabHooks`. It returns the hook
engine of the enclosing `NetlabProvider`, so the component must be rendered
inside it. `on` keeps its identity across renders, so the effect subscribes once.

```tsx
import { useNetlabHooks } from '@koseki2580/netlab';
import { useEffect } from 'react';

function PacketLogger() {
  const { on } = useNetlabHooks();

  useEffect(
    () =>
      on('packet:forward', async (ctx, next) => {
        console.log(`Packet: ${ctx.fromNodeId} → ${ctx.toNodeId}`);
        await next(); // continue forwarding
      }),
    [on], // `on` returns the unsubscribe function, run on unmount
  );

  return null;
}

// <NetlabProvider topology={topology}>
//   <NetlabCanvas />
//   <PacketLogger />
// </NetlabProvider>
```

Each `NetlabProvider` has its own engine. The exported `hookEngine` singleton is
a separate engine that the provider does not emit packet events on.

### Available hook points

| Hook             | Payload                                      |
| ---------------- | -------------------------------------------- |
| `packet:create`  | `{ packet, sourceNodeId }`                   |
| `packet:forward` | `{ packet, fromNodeId, toNodeId, decision }` |
| `packet:deliver` | `{ packet, destinationNodeId }`              |
| `packet:drop`    | `{ packet, nodeId, reason }`                 |

The full list (switch, router, TCP, fetch and sandbox events) is in
[docs/core/hooks.md](docs/core/hooks.md).

## API Reference

### Components

| Component                         | Description                                |
| --------------------------------- | ------------------------------------------ |
| `<NetlabProvider topology={...}>` | State provider; wrap your canvas with this |
| `<NetlabCanvas>`                  | maxGraph canvas with registered node types |
| `<RouteTable>`                    | Overlay showing the current routing table  |
| `<AreaLegend>`                    | Overlay showing network area colors        |

### Utilities

```ts
import { isInSubnet, parseCidr } from '@koseki2580/netlab';

isInSubnet('10.0.0.5', '10.0.0.0/24'); // true
parseCidr('10.0.0.0/24'); // { prefix: '10.0.0.0', length: 24 }
```

## Layer Plugins

Import only the layers you need:

```ts
import '@koseki2580/netlab/layers/l1-physical'; // Physical layer
import '@koseki2580/netlab/layers/l2-datalink'; // Switch / L2 forwarding
import '@koseki2580/netlab/layers/l3-network'; // Router / IP forwarding
import '@koseki2580/netlab/layers/l4-transport'; // TCP/UDP
import '@koseki2580/netlab/layers/l7-application'; // Client / Server nodes
```

## CLI

`netlab-run` runs a built-in scenario with an exported sandbox session and
checks JSON assertions against it, writing TAP (default) or JSON. The exit code
is the number of failed assertions.

```bash
npx netlab-run <scenario-id> <session.json> <assertions.json> [--tap|--json] [--verbose]
# without installing the package first:
npx -p @koseki2580/netlab netlab-run --help
```

Assertion kinds and output formats: [docs/cli/netlab-run.md](docs/cli/netlab-run.md).

## Design rules — two surfaces

netlab has two visual surfaces. **Pick one per component.**

|                   | terminal-surface                       | learning-surface                         |
| ----------------- | -------------------------------------- | ---------------------------------------- |
| Purpose           | analyse · observe · debug              | introduce · teach · summarize            |
| Used by           | Simulator, NodeDetailPanel, StatusLine | Gallery, PreFlightBrief, conclusion card |
| Background        | flat                                   | radial wash                              |
| Radius            | 4–8 px                                 | 8 / 16 / 24 px scale                     |
| Shadow            | **none**                               | one resting shadow                       |
| Backdrop blur     | **forbidden**                          | one hero / search glass strip            |
| Type              | mono primary                           | sans primary, mono for metadata          |
| Transition budget | 120 ms · 1 axis                        | 180 ms · 2 axes                          |
| Audience          | pro                                    | learner-first; pro opts out via the pill |

See [`docs/ui/theming.md`](docs/ui/theming.md#surfaces) for the token list. PRs
that mix surfaces will be rejected — the boundary is enforced in code review.

## Development

```bash
# Install dependencies
npm install

# Start demo dev server
npm run dev

# Run unit tests
npm test

# Type check
npm run typecheck

# Build library
npm run build

# Build demo (for GitHub Pages)
npm run build:demo
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
