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
- Built-in controls: simulation toolbar, packet timeline, route table overlay, area legend
- A topology editor, English and Japanese UI, light and dark themes

## Installation

```bash
npm install @koseki2580/netlab
```

**Peer dependencies** (install separately):

```bash
npm install react react-dom
```

## Quick Start

`NetlabApp` is the whole view in one component: canvas, simulation toolbar,
packet timeline, route table and area legend. Register the layer plugins once,
import the stylesheet, and give it a topology.

```tsx
// 1. Register layer plugins (once, at your app's entry point)
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l7-application';
import '@koseki2580/netlab/netlab.css';

import { NetlabApp } from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';

// 2. Define a topology: client — router — server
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
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:01',
          },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 540, y: 170 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
    },
  ],
  // sourceHandle / targetHandle name the router interface's `id`.
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1', targetHandle: 'eth0' },
    { id: 'e2', source: 'router-1', target: 'server-1', sourceHandle: 'eth1' },
  ],
  areas: [],
  routeTables: new Map(), // computed for you from the topology
};

// 3. Render. `simulation` adds the toolbar (Send Packet, play, step) and timeline.
export default function App() {
  return <NetlabApp topology={topology} simulation height={480} />;
}
```

A host has no gateway setting: it sends off-subnet traffic to the router
interface on its link (directly or through switches) whose subnet holds the
host's `ip`. Each router's connected networks are routed automatically.

`NetlabApp` props: `topology`, `width` (default `'100%'`), `height` (default
`500`), `simulation`, `timeline`, `routeTable`, `areaLegend`, `theme`, `style`,
`className`, `useMainThread` (run the simulation without a worker, e.g. under
a Content-Security-Policy without `worker-src blob:`), and the sandbox props
`sandboxEnabled`, `sandboxControlMode`, `embedMode`, `parentOrigin`.

`areas` and `routeTables` may be left out of the topology you give `NetlabApp`
or `NetlabProvider` (a topology read from JSON has no `Map`): type it
`NetworkTopologyInput`. Without the layer imports, devices draw as plain boxes
and packets are dropped; in development netlab warns on the console with the
import to add. It also warns about a topology that cannot work, such as a link
to a device id that does not exist, or `type: 'Router'` for `'router'`.

`NetlabApp` throws a `NetlabError` (`config/missing-topology`) without a
topology, so while yours loads, render something else:
`topology ? <NetlabApp topology={topology} /> : <p>Loading…</p>`.

## Compose your own layout

For control over the layout, use the pieces `NetlabApp` is made of.

```tsx
import {
  NetlabThemeScope,
  NetlabProvider,
  NetlabCanvas,
  RouteTable,
  AreaLegend,
} from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';
// Needs the Quick Start's layer imports, once at your app's entry point.

declare const topology: NetworkTopology; // e.g. the Quick Start topology

export function Diagram() {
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

`NetlabCanvas` fills its parent: give the parent a height. In a parent with no
height it shows 400 px high and, in development, warns. Without
`NetlabThemeScope` the canvas draws with the dark theme (the light one with
`colorMode="light"`); the other components need the scope for their colours.
`netlab.css` holds the link animations and panel resize handles.

## Send a packet

Wrap the canvas in `SimulationProvider`; `useSimulation()` then gives
`sendPacket`. `buildPing` builds an ICMP echo request from a node to an IPv4
address, so you do not assemble the Ethernet/IPv4/ICMP layers yourself.
`SimulationControls` is the toolbar (play, pause, step, reset). Place it
outside the `position: relative` canvas box, which holds the overlays such as
`AreaLegend`.

```tsx
import {
  NetlabThemeScope,
  NetlabProvider,
  NetlabCanvas,
  SimulationProvider,
  SimulationControls,
  useSimulation,
  buildPing,
} from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';

declare const topology: NetworkTopology; // e.g. the Quick Start topology
// Needs the Quick Start's layer imports, once at your app's entry point.

function PingButton() {
  const { sendPacket } = useSimulation();
  return (
    <button
      onClick={() => sendPacket(buildPing({ topology, from: 'client-1', to: '203.0.113.10' }))}
    >
      Ping the server
    </button>
  );
}

export function Simulator() {
  return (
    <NetlabThemeScope>
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <PingButton />
          <SimulationControls />
          <div style={{ position: 'relative', height: 480 }}>
            <NetlabCanvas />
          </div>
        </SimulationProvider>
      </NetlabProvider>
    </NetlabThemeScope>
  );
}
```

`sendPacket` computes the packet's whole path at once; the canvas then plays it
hop by hop as you press play or step. `buildPing` throws a `NetlabError`
(`invariant/not-found`) for an unknown `from` node, and (`invariant/no-ip`) when
it has no IPv4 address or `to` is not an IPv4 address. `to` is an address, not a
device id: `to: 'server-1'` throws, and the message gives the address to use
(`to: '203.0.113.10'`). A ping to an address no device owns is sent and dropped. `engine.ping(from, to)` from `useSimulation()` also
sends the echo reply back.

## Next.js and server rendering

`NetlabApp`, and `NetlabProvider` with `NetlabCanvas`, render on a server: in the
Next.js App Router (prerendered or not), or any streaming `react-dom/server`
render. The server sends the canvas box with the toolbar and panels; the diagram
is drawn in the browser once the page hydrates. You do not need
`dynamic(..., { ssr: false })`.

The package's entry and layer entries are client modules (`'use client'`), so a
Server Component can render `NetlabApp`. Register the layers in a `'use client'`
module, though, not in a Server Component: a Server Component's imports run only
on the server, so the browser would draw the devices without their layers (and
React would report a hydration mismatch). Keep them next to the component that
renders netlab:

```tsx
'use client';
// app/NetlabDiagram.tsx: the layer imports run on the server and in the browser.
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l7-application';
import '@koseki2580/netlab/netlab.css';

import { NetlabApp } from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';

export default function NetlabDiagram({ topology }: { topology: NetworkTopology }) {
  return <NetlabApp topology={topology} simulation height={480} />;
}
```

Then render it from any page or layout, a Server Component included. The
topology can come from the server: it is passed to the client as a prop.

```tsx
// app/page.tsx: a Server Component.
import type { NetworkTopology } from '@koseki2580/netlab';
import NetlabDiagram from './NetlabDiagram';

const topology: NetworkTopology = {
  // ...the Quick Start topology, or one your server loads
};

export default function Page() {
  return (
    <main>
      <h1>My network</h1>
      <NetlabDiagram topology={topology} />
    </main>
  );
}
```

The CommonJS build (`require`) works in either order: a layer first, or the
package first.

## Language

The UI ships in English and Japanese. Set `locale` on `NetlabProvider`; the
Japanese words load on demand.

```tsx
import {
  NetlabThemeScope,
  NetlabProvider,
  NetlabCanvas,
  I18nProvider,
  NetlabApp,
} from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';
// Needs the Quick Start's layer imports, once at your app's entry point.

declare const topology: NetworkTopology;

export function Japanese() {
  return (
    <NetlabThemeScope>
      <div style={{ position: 'relative', height: 480 }}>
        <NetlabProvider topology={topology} locale="ja">
          <NetlabCanvas />
        </NetlabProvider>
      </div>
    </NetlabThemeScope>
  );
}

// NetlabApp follows an enclosing I18nProvider.
export function JapaneseApp() {
  return (
    <I18nProvider locale="ja">
      <NetlabApp topology={topology} />
    </I18nProvider>
  );
}
```

## Theme

The default theme is dark (`NETLAB_DARK_THEME`). Pass `NETLAB_LIGHT_THEME`, or
your own partial theme, to `NetlabApp` or `NetlabThemeScope`; missing fields
fall back to the dark theme. The canvas follows the scope's light or dark mode;
`NetlabCanvas colorMode="light" | "dark"` overrides it.

```tsx
import {
  NetlabApp,
  NetlabThemeScope,
  NetlabProvider,
  NetlabCanvas,
  NETLAB_LIGHT_THEME,
} from '@koseki2580/netlab';
import type { NetworkTopology } from '@koseki2580/netlab';
// Needs the Quick Start's layer imports, once at your app's entry point.

declare const topology: NetworkTopology;

export const LightApp = () => <NetlabApp topology={topology} theme={NETLAB_LIGHT_THEME} />;

export const LightDiagram = () => (
  <NetlabThemeScope theme={NETLAB_LIGHT_THEME}>
    <div style={{ position: 'relative', height: 480 }}>
      <NetlabProvider topology={topology}>
        <NetlabCanvas />
      </NetlabProvider>
    </div>
  </NetlabThemeScope>
);
```

The theme is applied as `--netlab-*` CSS custom properties, which your own CSS
can also override.

## Editor

`TopologyEditor` lets users place devices, draw links and run packets. Give it
a sized box. `initialTopology` is read on mount; `onTopologyChange` is called
after each change (not on mount).

```tsx
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l7-application';
import '@koseki2580/netlab/netlab.css';
import { useState } from 'react';
import { TopologyEditor } from '@koseki2580/netlab';
import type { EditorTopology } from '@koseki2580/netlab';

export function Editor() {
  const [topology, setTopology] = useState<EditorTopology>({ nodes: [], edges: [] });
  return (
    <div style={{ height: 600 }}>
      <TopologyEditor initialTopology={topology} onTopologyChange={setTopology} />
      <p>{topology.nodes.length} devices</p>
    </div>
  );
}
```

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

Importing `@koseki2580/netlab/layers/l3-network` registers the built-in
protocols — connected, static, OSPF, OSPFv3, BGP and RIP — with
`protocolRegistry`, and routes are recomputed whenever the topology changes.
Call `protocolRegistry.register` only for a routing protocol of your own, or to
put back one you removed:

```ts
import { protocolRegistry } from '@koseki2580/netlab';
import { ospfProtocol } from '@koseki2580/netlab/layers/l3-network';

protocolRegistry.unregister(ospfProtocol.name); // simulate without OSPF
protocolRegistry.register(ospfProtocol); // and bring it back
```

### Static routes

Define routes directly on router nodes via `staticRoutes`:

```ts
import type { StaticRouteConfig } from '@koseki2580/netlab';

const staticRoutes: StaticRouteConfig[] = [
  { destination: '0.0.0.0/0', nextHop: '203.0.113.254' }, // default route
  { destination: '192.168.0.0/24', nextHop: '10.0.0.254', metric: 10 },
];
```

| Field         | Description                                               |
| ------------- | --------------------------------------------------------- |
| `destination` | CIDR notation (e.g. `10.0.0.0/24`)                        |
| `nextHop`     | Next-hop IP address, or `"direct"` for connected networks |
| `metric`      | Optional metric (default `0`)                             |

## Hook Engine

Observe packet events with `useNetlabHooks`. It returns the hook engine of the
enclosing `NetlabProvider`, so the component must be rendered inside it. `on`
keeps its identity across renders, so the effect subscribes once.

Packet events fire during playback, not on send: `sendPacket` computes the
whole path at once, and each `step()` (or tick of `play()`) that moves onto a
hop fires that hop's event. Handlers observe — the path is already decided, so
they cannot change where the packet goes. The same holds for the toolbar: its
Send Packet shows the result at once, and step or Play then replays the hops
on the canvas, firing the packet hooks as they go.

```tsx
import { useNetlabHooks } from '@koseki2580/netlab';
import { useEffect } from 'react';

export function PacketLogger() {
  const { on } = useNetlabHooks();

  useEffect(
    () =>
      on('packet:forward', async (ctx, next) => {
        // The link crossed on this hop: the forwarding device → the next device.
        console.log(`Packet: ${ctx.fromNodeId} → ${ctx.toNodeId}`);
        await next(); // let later handlers see the event too
      }),
    [on], // `on` returns the unsubscribe function, run on unmount
  );

  return null;
}

// <NetlabProvider topology={topology}>
//   <SimulationProvider>
//     <NetlabCanvas />
//     <PacketLogger />
//   </SimulationProvider>
// </NetlabProvider>
```

Each `NetlabProvider` has its own engine. The exported `hookEngine` singleton is
a separate engine that the provider does not emit packet events on.

### Available hook points

| Hook             | Fires when playback reaches…                    | Payload                                      |
| ---------------- | ----------------------------------------------- | -------------------------------------------- |
| `packet:create`  | the hop where the packet starts                 | `{ packet, sourceNodeId }`                   |
| `packet:forward` | a hop where `fromNodeId` sends it to `toNodeId` | `{ packet, fromNodeId, toNodeId, decision }` |
| `packet:deliver` | the hop where it is delivered                   | `{ packet, destinationNodeId }`              |
| `packet:drop`    | the hop where it is dropped                     | `{ packet, nodeId, reason }`                 |

The full list (switch, router, TCP, fetch and sandbox events) is in
[docs/core/hooks.md](https://github.com/koseki2580/netlab/blob/main/docs/core/hooks.md).

## API Reference

### Components

| Component                         | Description                                                    |
| --------------------------------- | -------------------------------------------------------------- |
| `<NetlabApp topology={...}>`      | Ready-made view: provider, canvas, toolbar, timeline, overlays |
| `<NetlabProvider topology={...}>` | State provider; wrap your canvas with this                     |
| `<NetlabCanvas>`                  | maxGraph canvas with registered node types                     |
| `<NetlabThemeScope>`              | Supplies the theme's colours to everything inside              |
| `<SimulationProvider>`            | Packet simulation; enables `useSimulation()`                   |
| `<SimulationControls>`            | Simulation toolbar: send, play, pause, step, reset             |
| `<RouteTable>`                    | Overlay showing the current routing table                      |
| `<AreaLegend>`                    | Overlay showing network area colors                            |
| `<TopologyEditor>`                | Editor: place devices, draw links, run packets                 |

### Utilities

```ts
import { isInSubnet, parseCidr } from '@koseki2580/netlab';

isInSubnet('10.0.0.5', '10.0.0.0/24'); // true
parseCidr('10.0.0.0/24'); // { prefix: '10.0.0.0', length: 24 }
```

`buildPing({ topology, from, to, ttl? })` builds a ping packet for `sendPacket`
(see [Send a packet](#send-a-packet)).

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

Assertion kinds and output formats:
[docs/cli/netlab-run.md](https://github.com/koseki2580/netlab/blob/main/docs/cli/netlab-run.md).

## Contributing

Development setup and design rules are in
[CONTRIBUTING.md](https://github.com/koseki2580/netlab/blob/main/CONTRIBUTING.md).

## License

MIT
