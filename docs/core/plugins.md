# Layer Plugins

> **Status**: ✅ Implemented

netlab supports custom layer plugins that extend the visualization and simulation behavior.

## What a Plugin Does

A `LayerPlugin` provides:

1. **`nodeTypes`** — React components that draw the devices at this layer, keyed by node `type` (the simulator canvas renders each one inside its maxGraph cell)
2. **`deviceRoles`** (optional) — which device roles this plugin handles (e.g., `['switch', 'bridge']`)
3. **`forwarder`** (optional) — factory function that creates a `Forwarder` for packet processing

## Built-in Plugins

| Plugin         | Import                                     | Status      |
| -------------- | ------------------------------------------ | ----------- |
| L1 Physical    | `@koseki2580/netlab/layers/l1-physical`    | Stub        |
| L2 Data Link   | `@koseki2580/netlab/layers/l2-datalink`    | Implemented |
| L3 Network     | `@koseki2580/netlab/layers/l3-network`     | Implemented |
| L4 Transport   | `@koseki2580/netlab/layers/l4-transport`   | Stub        |
| L7 Application | `@koseki2580/netlab/layers/l7-application` | Visual only |

## Registering Built-in Plugins

Import as side-effects **before** rendering:

```typescript
import '@koseki2580/netlab/layers/l1-physical';
import '@koseki2580/netlab/layers/l2-datalink';
import '@koseki2580/netlab/layers/l3-network';
import '@koseki2580/netlab/layers/l7-application';
```

## Writing a Custom Plugin

```typescript
import { registerLayerPlugin } from '@koseki2580/netlab';
import type { LayerPlugin } from '@koseki2580/netlab';
import { MyFirewallNode } from './MyFirewallNode';
import { FirewallForwarder } from './FirewallForwarder';

const firewallPlugin: LayerPlugin = {
  layerId: 'l3',
  nodeTypes: {
    firewall: MyFirewallNode,
  },
  deviceRoles: ['firewall'],
  forwarder: (nodeId, topology) => new FirewallForwarder(nodeId, topology),
};

registerLayerPlugin(firewallPlugin);
```

## `LayerPlugin` Interface

```typescript
interface LayerPlugin {
  layerId: LayerId; // 'l1' | 'l2' | 'l3' | 'l4' | 'l7'
  nodeTypes: NodeTypes; // node type → React component ({ id, data, type?, selected? } props)
  deviceRoles?: string[]; // device roles handled by this plugin
  forwarder?: ForwarderFactory; // (nodeId, topology) => Forwarder
}
```

## `Forwarder` Interface

```typescript
interface Forwarder {
  receive(
    packet: Packet,
    ingressPort: string,
    ctx: { neighbors: Array<{ nodeId: string; edgeId: string }> },
  ): Promise<ForwardDecision>;
}

type ForwardDecision =
  | {
      action: 'forward';
      nextNodeId: string;
      edgeId: string;
      egressPort: string;
      egressInterfaceId?: string;
      packet: Packet;
    }
  | {
      action: 'flood';
      forward?: { nextNodeId: string; edgeId: string; egressPort: string; packet: Packet };
      copies: ReadonlyArray<{
        nextNodeId: string;
        edgeId: string;
        egressPort: string;
        packet: Packet;
      }>;
      packet: Packet;
    }
  | { action: 'deliver'; packet: Packet }
  | { action: 'drop'; reason: string };
```

The `forward` variant is authoritative: `SimulationEngine` executes `nextNodeId` and `edgeId`
directly instead of translating `egressPort` through its own routing heuristics.

A switch that sends a frame out of several ports returns `flood`. The trace follows `forward`, the
copy towards the destination, and lists `copies` on that hop (`PacketHop.flood`) without adding hops.
With no `forward`, the trace ends at the device as a drop with reason `no-receiver`. See
[Behaviour migrations](deprecation-lifecycle.md#switches-learn-mac-addresses-and-copy-frames-they-cannot-place).

## Overriding a Built-in Plugin

Calling `registerLayerPlugin` with the same `layerId` as an existing plugin overwrites it.
A warning is printed to the console.

```typescript
// Replace the default L2 switch with a custom VLAN-aware switch
registerLayerPlugin({
  layerId: 'l2',
  nodeTypes: { switch: VlanSwitchNode, host: VlanHostNode },
  forwarder: (nodeId, topology) => new VlanSwitchForwarder(nodeId, topology),
});
```
