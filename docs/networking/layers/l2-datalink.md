# L2 – Data Link Layer

> **Status**: ✅ Implemented

The data link layer handles Ethernet frame forwarding using MAC addresses.

## Devices

- **Switch**: Learns MAC→port mappings and forwards frames intelligently
- **Host (NIC)**: Has a MAC address, sends/receives Ethernet frames

## Packet Format: Ethernet Frame

```typescript
interface EthernetFrame {
  layer: 'L2';
  srcMac: string; // e.g. 'aa:bb:cc:dd:ee:01'
  dstMac: string;
  etherType: number; // 0x0800 = IPv4
  vlanTag?: VlanTag; // present on 802.1Q-tagged trunk traffic
  payload: IpPacket;
}
```

## VLAN Tagging

Netlab supports IEEE 802.1Q VLAN tagging on switch trunks.

- Access ports classify ingress traffic into one VLAN and always emit untagged frames.
- Trunk ports may carry multiple VLANs and tag all non-native VLAN traffic.
- Broadcast and unknown-unicast flooding are restricted to ports that carry the resolved VLAN.
- MAC learning is scoped per VLAN, so the same MAC can appear in multiple broadcast domains.

See [vlan.md](../vlan.md) for the full VLAN ingress/egress matrix and router-on-a-stick model.

## STP Loop Avoidance

Netlab supports an educational subset of IEEE 802.1D Spanning Tree Protocol.

- Switches elect a root bridge from Bridge ID (priority + MAC).
- Non-root switches keep one Root Port toward the root.
- Each redundant segment keeps one Designated Port and blocks the loser.
- `SwitchForwarder` drops frames arriving on blocked ports and excludes blocked ports from flood
  and unicast egress candidates.

See [stp.md](../stp.md) for the full algorithm, data model, and configuration surface.

## Switch Forwarding Specification

### MAC Learning

When a frame is received on a port, the switch resolves the ingress VLAN and records
`vlanId:srcMac → ingressPort` in its MAC table.

### Forwarding Rules

| Condition                              | Action                                                     |
| -------------------------------------- | ---------------------------------------------------------- |
| `dstMac == ff:ff:ff:ff:ff:ff`          | Flood only across ports that carry the ingress VLAN        |
| `dstMac` in the per-VLAN MAC table     | Forward to the matching port if that port carries the VLAN |
| `dstMac` not in the per-VLAN MAC table | Flood only across ports that carry the ingress VLAN        |

### MAC Table

The MAC table is maintained per-switch in `SwitchForwarder` and keyed by VLAN plus MAC
address. The current engine uses a destination-aware single-path approximation instead of
duplicating one frame into multiple concurrent flood branches. This keeps the trace
deterministic and readable in the visualizer.

## Node Types

- `switch` — L2 switch node
- `host-l2` — Host node at L2 (shows MAC address)

## Plugin Import

```typescript
import '@koseki2580/netlab/layers/l2-datalink';
```

See [switch.md](../devices/switch.md) for the Switch device spec and [vlan.md](../vlan.md) for
VLAN-specific behavior. See [stp.md](../stp.md) for spanning-tree loop prevention.
See [multicast.md](../multicast.md) for IGMP snooping and multicast forwarding.

### Multicast Forwarding

When the destination MAC falls in the `01:00:5e:xx:xx:xx` multicast range, `SwitchForwarder`
consults a `MulticastTable` to restrict forwarding:

- **Link-local** (`224.0.0.0/24`): always flooded to all in-VLAN ports.
- **Learned group**: forwarded only to ports that registered via IGMP Report.
- **Unlearned group**: flooded to all in-VLAN ports (standard fallback).

IGMP control messages (Query, Report, Leave) are always flooded regardless of snooping
state, making snooping transparent to endpoints.

See [multicast.md](../multicast.md) for the full data model and snooping algorithm.
