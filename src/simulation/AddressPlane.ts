import type { NetlabNode, NetworkTopology } from '../types/topology';
import { EMPTY_FAILURE_STATE, makeInterfaceFailureId, type FailureState } from '../types/failure';
import type { VrrpMember } from '../types/vrrp';
import { electVrrpMaster, virtualRouterMac } from '../layers/l3-network/VrrpStateMachine';
import { interfaceMatchesTarget, logicalInterfaces } from '../layers/l3-network/logicalInterfaces';
import { reservedAddressKind } from '../utils/cidr';
import { canonicalizeIpv6, isIpv6Address } from '../utils/ipv6';
import { deriveDeterministicMac } from '../utils/network';
import { nodeOwnsIp, primaryNodeIp, type AddressView } from './addressView';

export { nodeOwnsIp } from './addressView';

/** Where addresses leased at run time (DHCP) are read from. */
export interface RuntimeAddressSource {
  getRuntimeNodeIp(nodeId: string): string | null;
}

/**
 * MACs that stand for "not configured": all zeros, and the two values packet
 * builders put in a frame before the pipeline resolves the real ones.
 */
export function isPlaceholderMac(mac: string): boolean {
  const normalized = mac.trim().toLowerCase();
  return (
    normalized === '00:00:00:00:00:00' ||
    normalized === '00:00:00:00:00:01' ||
    normalized === '00:00:00:00:00:02'
  );
}

/**
 * Whether a router interface was given the network or broadcast address of its
 * own prefix. No device may hold either, so the engine refuses the interface:
 * it owns nothing, and what would cross it is dropped as `reserved-address`.
 */
export function isReservedInterface(iface: { ipAddress: string; prefixLength: number }): boolean {
  return (
    iface.ipAddress !== '' && reservedAddressKind(iface.ipAddress, iface.prefixLength) !== null
  );
}

/** Two spellings of one address, IPv6 compared in canonical form. */
export function sameAddress(left: string | undefined, right: string): boolean {
  if (left === undefined) return false;
  if (left === right) return true;
  return isIpv6Address(right) && isIpv6Address(left)
    ? canonicalizeIpv6(left) === canonicalizeIpv6(right)
    : false;
}

/**
 * The one answer to "what is this node's address, who owns address x, what is
 * this node's MAC". Static addresses come from the topology; leased ones from
 * the runtime source. It holds no state of its own, so a lease shows up here
 * the moment it is granted and disappears when the leases are cleared.
 */
export class AddressPlane implements AddressView {
  /**
   * @param failure What is off or cut where this plane is asked: a VRRP member
   *   there is not elected. The engine's own plane has nothing off; a send
   *   asks the plane `under` its own failure state.
   */
  constructor(
    private readonly topology: NetworkTopology,
    private readonly runtime: RuntimeAddressSource | null = null,
    private readonly failure: FailureState = EMPTY_FAILURE_STATE,
  ) {}

  /**
   * The same addresses seen under `failure`. Who holds a VRRP virtual address
   * depends on it: when the master is off, or its link is cut, the backup with
   * the highest priority holds it (RFC 9568 §6.4.2). Each send carries its own
   * view, so sends under way at once never see each other's failures.
   */
  under(failure: FailureState): AddressPlane {
    return failure === this.failure ? this : new AddressPlane(this.topology, this.runtime, failure);
  }

  /** A router interface's links: those that name it, else all of the router's links. */
  private interfaceUp(node: NetlabNode, interfaceId: string): boolean {
    if (this.failure.downNodeIds.has(node.id)) return false;
    if (this.failure.downInterfaceIds.has(makeInterfaceFailureId(node.id, interfaceId))) {
      return false;
    }
    const links = this.topology.edges.filter(
      (edge) => edge.source === node.id || edge.target === node.id,
    );
    const named = links.filter(
      (edge) =>
        (edge.source === node.id && edge.sourceHandle === interfaceId) ||
        (edge.target === node.id && edge.targetHandle === interfaceId),
    );
    const own = named.length > 0 ? named : links;
    return (
      own.length === 0 ||
      own.some((edge) => edge.data?.state !== 'down' && !this.failure.downEdgeIds.has(edge.id))
    );
  }

  /**
   * The VRRP master for virtual address `ip` now (RFC 9568 §6.4): among the
   * routers whose interface carries `ip` as its virtual address and is up,
   * the highest priority, then the highest real address. `null` when `ip` is
   * no virtual address, or every member is down.
   */
  vrrpMaster(ip: string): VrrpMember | null {
    const members: VrrpMember[] = [];
    for (const node of this.topology.nodes) {
      if (node.data.role !== 'router') continue;
      for (const iface of node.data.interfaces ?? []) {
        if (!iface.vrrp || !sameAddress(iface.vrrp.virtualIp, ip)) continue;
        if (!this.interfaceUp(node, iface.id)) continue;
        members.push({
          nodeId: node.id,
          interfaceId: iface.id,
          realIp: iface.ipAddress,
          config: iface.vrrp,
        });
      }
    }
    return members.length === 0 ? null : electVrrpMaster(members);
  }

  /**
   * The MAC `node` answers with for `ip` when `ip` is a VRRP virtual address
   * it holds as master: the virtual router MAC, 00-00-5E-00-01-{VRID} for
   * IPv4 (RFC 9568 §7.3). `null` otherwise.
   */
  vrrpMacFor(node: NetlabNode, ip: string): string | null {
    const master = this.vrrpMaster(ip);
    return master?.nodeId === node.id ? virtualRouterMac(master.config) : null;
  }

  findNode(nodeId: string): NetlabNode | null {
    return this.topology.nodes.find((candidate) => candidate.id === nodeId) ?? null;
  }

  nodeIp(node: NetlabNode | null): string | undefined {
    if (!node) return undefined;
    return this.runtime?.getRuntimeNodeIp(node.id) ?? node.data.ip;
  }

  /** `nodeIp`, falling back to the first interface's address (routers). */
  primaryIp(node: NetlabNode | null): string | null {
    return primaryNodeIp(this, node);
  }

  ownsIp(node: NetlabNode, ip: string): boolean {
    if (
      logicalInterfaces(node).some((iface) => iface.ipAddress === ip && isReservedInterface(iface))
    ) {
      return false;
    }
    if (nodeOwnsIp(node, ip, this.nodeIp(node), sameAddress)) return true;
    // A VRRP virtual address belongs to the master alone (RFC 9568 §6.4.3).
    return (
      node.data.role === 'router' &&
      (node.data.interfaces ?? []).some((iface) => sameAddress(iface.vrrp?.virtualIp, ip)) &&
      this.vrrpMacFor(node, ip) !== null
    );
  }

  /**
   * Whether a host's address is the network or broadcast address of its LAN.
   * A host carries no prefix of its own, so the prefix is that of the router
   * interface whose network the address is on. Without one, nothing is refused.
   */
  hasReservedAddress(node: NetlabNode): boolean {
    if (node.data.role !== 'client' && node.data.role !== 'server') return false;
    const ip = this.nodeIp(node);
    if (!ip || isIpv6Address(ip)) return false;
    for (const router of this.topology.nodes) {
      const lan = logicalInterfaces(router).find(
        (iface) => !isReservedInterface(iface) && interfaceMatchesTarget(iface, ip),
      );
      if (lan) return reservedAddressKind(ip, lan.prefixLength) !== null;
    }
    return false;
  }

  findOwner(ip: string): NetlabNode | null {
    return this.topology.nodes.find((node) => this.ownsIp(node, ip)) ?? null;
  }

  /** The node's own `mac`, unless it is missing or a placeholder. */
  configuredMac(node: NetlabNode): string | null {
    const mac = node.data.mac;
    return typeof mac === 'string' && mac.length > 0 && !isPlaceholderMac(mac) ? mac : null;
  }

  /** A host's MAC: the configured one, else one derived from its id. */
  endpointMac(node: NetlabNode): string {
    return this.configuredMac(node) ?? deriveDeterministicMac(node.id);
  }
}
