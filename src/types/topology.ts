import type { GraphEdge, GraphNode } from './graph';
import type { LayerId } from './layers';
import type {
  BgpConfig,
  OspfConfig,
  OspfV3Config,
  PortForwardingRule,
  RipConfig,
  RouterInterface,
  StaticRoute6Config,
  StaticRouteConfig,
  RouteEntry,
} from './routing';
import type { LacpConfig } from './lacp';
import type { NetworkArea } from './areas';
import type { DhcpClientConfig, DhcpServerConfig, DnsServerConfig } from './services';
import type { LinkQosConfig } from './link';
import type { NetflowConfig, SflowConfig } from './observability';
import type { WifiConfig, WirelessLinkConfig } from './wireless';
import type { VrfConfig, VtepConfig } from './tunneling';

/** Configuration of one device: the `data` of a {@link NetlabNode}. */
export interface NetlabNodeData extends Record<string, unknown> {
  /** Name shown on the canvas and in panels. */
  label: string;
  /** Layer whose registered plugin draws and forwards for this device: `'l1'`, `'l2'`, `'l3'`, `'l4'` or `'l7'`. */
  layerId: LayerId;
  /** Device kind, e.g. `'router'`, `'switch'`, `'client'`, `'server'`. The simulation treats `'router'` specially. */
  role: string;
  /**
   * IPv4 address of a host, without prefix length, e.g. `'10.0.0.10'`. A host
   * has no gateway setting: off-subnet traffic goes to the router interface
   * on its link (directly or through switches) whose subnet holds this address.
   */
  ip?: string;
  /** IPv6 address of a host, without prefix length, e.g. `'2001:db8:1::10'`. */
  ipv6?: string;
  /** MAC address, colon-separated hex, e.g. `'aa:bb:cc:dd:ee:ff'`. */
  mac?: string;
  /** ARP entries a router starts with: IPv4 address → MAC address. */
  arpTable?: Record<string, string>;
  /** Id of the {@link NetworkArea} this device belongs to. */
  areaId?: string;
  // Router-specific
  /** Router interfaces, each with its own address and MAC. */
  interfaces?: RouterInterface[];
  /** IPv4 static routes. */
  staticRoutes?: StaticRouteConfig[];
  /** IPv6 static routes. */
  staticRoutes6?: StaticRoute6Config[];
  /** OSPFv2 (IPv4) configuration. */
  ospfConfig?: OspfConfig;
  /** OSPFv3 (IPv6) configuration. */
  ospfv3Config?: OspfV3Config;
  /** RIP configuration. */
  ripConfig?: RipConfig;
  /** BGP configuration. */
  bgpConfig?: BgpConfig;
  /** NAT port-forwarding rules (external port → internal address and port). */
  portForwardingRules?: PortForwardingRule[];
  /** Router only: track TCP/UDP connections so the ACLs let replies to recorded flows back in. Default `false`. */
  statefulFirewall?: boolean;
  /** NetFlow flow-cache configuration. */
  netflow?: NetflowConfig;
  /** VRF instances on this router. */
  vrfs?: VrfConfig[];
  /** VXLAN tunnel endpoint configuration. */
  vtep?: VtepConfig;
  /** MPLS label tables. */
  mpls?: import('./tunneling').MplsTables;
  // Service-specific
  /** DHCP server configuration. */
  dhcpServer?: DhcpServerConfig;
  /** DHCP client configuration. */
  dhcpClient?: DhcpClientConfig;
  /** DNS server configuration. */
  dnsServer?: DnsServerConfig;
  // Switch-specific
  /** Switch ports. */
  ports?: SwitchPort[];
  /** VLANs defined on the switch. */
  vlans?: VlanConfig[];
  /** Spanning-tree overrides for this switch. */
  stpConfig?: StpConfig;
  /** sFlow sampling configuration. */
  sflow?: SflowConfig;
  /** Wi-Fi configuration (access point or station). */
  wifi?: WifiConfig;
}

export interface SwitchPort {
  id: string;
  name: string;
  macAddress: string;
  vlanMode?: 'access' | 'trunk';
  accessVlan?: number;
  trunkAllowedVlans?: number[];
  nativeVlan?: number;
  stpPathCost?: number;
  sflowEnabled?: boolean;
  lacp?: LacpConfig;
}

export interface VlanConfig {
  vlanId: number;
  name?: string;
}

/** A device in the topology: an id, a canvas `position` and its {@link NetlabNodeData}. */
export type NetlabNode = GraphNode<NetlabNodeData>;

/** Configuration of one link: the `data` of a {@link NetlabEdge}. */
export interface NetlabEdgeData extends Record<string, unknown> {
  /**
   * Link MTU in bytes. A packet is limited by the smaller of this and the
   * egress interface's `mtu`; unset means the link adds no limit.
   */
  mtuBytes?: number;
  /**
   * `down` — the link has failed and carries nothing. `blocked` — the link
   * works but is deliberately kept out of forwarding, as spanning tree does to
   * break a loop. The canvas draws each differently from a healthy link.
   */
  state?: 'up' | 'down' | 'blocked';
  /** Bandwidth, delay, loss and queueing of the link. */
  link?: LinkQosConfig;
  /** Radio parameters when the link is wireless. */
  wireless?: WirelessLinkConfig;
}

/** A link between two devices: `source` and `target` are node ids. */
export type NetlabEdge = GraphEdge<NetlabEdgeData>;

/** A whole network: its devices, links, areas and computed routing state. */
export interface NetworkTopology {
  /** Devices. */
  nodes: NetlabNode[];
  /** Links between devices. */
  edges: NetlabEdge[];
  /** Areas drawn behind the devices; pass `[]` for none. */
  areas: NetworkArea[];
  /**
   * Best routes per router, keyed by router node id. `NetlabProvider`
   * recomputes this from the topology, so callers may pass `new Map()`.
   */
  routeTables: Map<string, RouteEntry[]>;
  /** Spanning-tree state per switch port, keyed `<switchNodeId>:<portId>`. Filled in by `NetlabProvider`. */
  stpStates?: Map<string, StpPortRuntime>;
  /** The elected spanning-tree root bridge, or `null` when there is none. Filled in by `NetlabProvider`. */
  stpRoot?: BridgeId | null;
}

/**
 * A topology as an app hands it to `NetlabProvider` or `NetlabApp`: `areas` and
 * `routeTables` may be left out (a topology read from JSON has no `Map`). The
 * provider fills them in — no areas, and route tables it computes.
 */
export type NetworkTopologyInput = Omit<NetworkTopology, 'areas' | 'routeTables'> &
  Partial<Pick<NetworkTopology, 'areas' | 'routeTables'>>;

/**
 * Serializable topology snapshot used in controlled API callbacks.
 * Excludes computed route tables, which are recomputed by NetlabProvider.
 */
export type TopologySnapshot = Pick<NetworkTopology, 'nodes' | 'edges' | 'areas'>;

// --- STP (IEEE 802.1D) ---

/** 64-bit Bridge Identifier: 16-bit priority + 48-bit MAC address. */
export interface BridgeId {
  priority: number;
  mac: string;
}

export type StpPortRole = 'ROOT' | 'DESIGNATED' | 'BLOCKED' | 'DISABLED';

/** Simplified 3-state port state (educational). */
export type StpPortState = 'FORWARDING' | 'BLOCKING' | 'DISABLED';

/** Runtime STP metadata for a single switch port, produced by computeStp(). */
export interface StpPortRuntime {
  switchNodeId: string;
  portId: string;
  role: StpPortRole;
  state: StpPortState;
  designatedBridge: BridgeId;
  rootPathCost: number;
}

/** Per-switch admin overrides — all optional. */
export interface StpConfig {
  priority?: number;
  disabledPortIds?: string[];
}
