import type { FailureState } from '../../../types/failure';
import type { InFlightPacket } from '../../../types/packets';
import type { NetlabNode } from '../../../types/topology';
import { deriveDeterministicMac } from '../../../utils/network';
import { isIpv6Address } from '../../../utils/ipv6';
import type { AddressPlane } from '../../AddressPlane';
import type { InterfaceResolver } from './InterfaceResolver';
import {
  interfaceMatchesTarget,
  type LogicalRouterInterface,
} from '../../../layers/l3-network/logicalInterfaces';

function interfaceAddress(iface: LogicalRouterInterface, targetIp: string): string {
  return isIpv6Address(targetIp) && iface.ipv6Address ? iface.ipv6Address : iface.ipAddress;
}

export class MacResolver {
  constructor(
    private readonly ifaceResolver: InterfaceResolver,
    private readonly addresses: AddressPlane,
  ) {}

  resolveEndpointMac(nodeId: string): string | null {
    const node = this.ifaceResolver.findNode(nodeId);
    if (!node || (node.data.role !== 'client' && node.data.role !== 'server')) {
      return null;
    }

    return this.addresses.endpointMac(node);
  }

  findMatchingNodeThroughSwitches(
    switchNodeId: string,
    sourceNodeId: string,
    targetIp: string | null,
    targetNodeId: string | undefined,
    failureState: FailureState,
    visited = new Set<string>(),
  ): NetlabNode | null {
    if (visited.has(switchNodeId)) return null;
    visited.add(switchNodeId);

    const neighbors = this.ifaceResolver.getNeighbors(switchNodeId, sourceNodeId, failureState);
    const switchNeighbors = [];

    for (const neighbor of neighbors) {
      const node = this.ifaceResolver.findNode(neighbor.nodeId);
      if (!node) continue;

      if (node.data.role === 'switch') {
        switchNeighbors.push(node.id);
        continue;
      }

      const matchesTarget =
        (targetNodeId !== undefined && node.id === targetNodeId) ||
        (targetIp !== null && this.addresses.under(failureState).ownsIp(node, targetIp));

      if (matchesTarget) {
        return node;
      }
    }

    for (const neighborId of switchNeighbors) {
      const match = this.findMatchingNodeThroughSwitches(
        neighborId,
        switchNodeId,
        targetIp,
        targetNodeId,
        failureState,
        visited,
      );
      if (match) return match;
    }

    return null;
  }

  findFirstNonSwitchNode(
    switchNodeId: string,
    sourceNodeId: string,
    failureState: FailureState,
    visited = new Set<string>(),
  ): NetlabNode | null {
    if (visited.has(switchNodeId)) return null;
    visited.add(switchNodeId);

    const neighbors = this.ifaceResolver.getNeighbors(switchNodeId, sourceNodeId, failureState);
    for (const neighbor of neighbors) {
      const node = this.ifaceResolver.findNode(neighbor.nodeId);
      if (!node) continue;
      if (node.data.role !== 'switch') {
        return node;
      }
    }

    for (const neighbor of neighbors) {
      const node = this.ifaceResolver.findNode(neighbor.nodeId);
      if (node?.data.role !== 'switch') continue;

      const match = this.findFirstNonSwitchNode(node.id, switchNodeId, failureState, visited);
      if (match) return match;
    }

    return null;
  }

  resolveEffectiveLayer2Destination(
    currentNodeId: string,
    nextNodeId: string,
    packet: InFlightPacket,
    failureState: FailureState,
    nextHopIp?: string,
  ): NetlabNode | null {
    const nextNode = this.ifaceResolver.findNode(nextNodeId);
    if (!nextNode) return null;
    if (nextNode.data.role !== 'switch') {
      return nextNode;
    }

    const currentNode = this.ifaceResolver.findNode(currentNodeId);
    if (!currentNode) return null;

    let targetIp: string | null = packet.frame.payload.dstIp;
    let targetNodeId: string | undefined = packet.dstNodeId;

    if (currentNode.data.role === 'client' || currentNode.data.role === 'server') {
      const senderIp = this.addresses.nodeIp(currentNode);
      if (senderIp && targetIp) {
        const gateway = this.ifaceResolver.findGatewayThroughSwitches(
          nextNodeId,
          currentNodeId,
          senderIp,
          failureState,
        );
        if (gateway && !interfaceMatchesTarget(gateway.iface, targetIp)) {
          // Behind VRRP the gateway is whichever router is master now (RFC 9568).
          const master = gateway.iface.vrrp
            ? this.addresses.under(failureState).vrrpMaster(gateway.iface.vrrp.virtualIp)
            : null;
          return (master && this.ifaceResolver.findNode(master.nodeId)) ?? gateway.node;
        }
      }
      // A VRRP virtual address on the LAN: the frame goes to its master, whoever was meant.
      if (targetIp && this.addresses.under(failureState).vrrpMaster(targetIp)) {
        targetNodeId = undefined;
      }
    }

    if (currentNode.data.role === 'router') {
      // The router's own decision names the next hop; the destination itself
      // when it is on a connected network.
      if (nextHopIp !== undefined && nextHopIp !== packet.frame.payload.dstIp) {
        targetIp = nextHopIp;
        targetNodeId = undefined;
      }
    }

    return (
      this.findMatchingNodeThroughSwitches(
        nextNodeId,
        currentNodeId,
        targetIp,
        targetNodeId,
        failureState,
      ) ?? this.findFirstNonSwitchNode(nextNodeId, currentNodeId, failureState)
    );
  }

  resolveRouterMac(
    currentNodeId: string,
    routerNodeId: string,
    packet: InFlightPacket,
    failureState: FailureState,
    egressInterfaceId?: string,
    nextHopIp?: string,
  ): string | null {
    const routerNode = this.ifaceResolver.findNode(routerNodeId);
    if (routerNode?.data.role !== 'router') return null;
    // Who holds a VRRP virtual address depends on what is off in this send.
    const addresses = this.addresses.under(failureState);

    const routerInterfaces = this.ifaceResolver.getLogical(routerNode);
    const currentNode = this.ifaceResolver.findNode(currentNodeId);
    const dstIp = packet.frame.payload.dstIp;

    // The address the sender asked for is a VRRP virtual address this router
    // holds as master: it answers with the virtual MAC (RFC 9568 §7.3).
    const asked =
      currentNode?.data.role === 'router' && nextHopIp !== undefined && nextHopIp !== dstIp
        ? nextHopIp
        : dstIp;
    const virtualMac = addresses.vrrpMacFor(routerNode, asked);
    if (virtualMac) return virtualMac;

    if (currentNode?.data.role === 'router') {
      if (nextHopIp !== undefined && nextHopIp !== packet.frame.payload.dstIp) {
        const nextHopInterface = routerInterfaces.find(
          (iface) => iface.ipAddress === nextHopIp || iface.ipv6Address === nextHopIp,
        );
        if (nextHopInterface) return nextHopInterface.macAddress;
      }

      const egressInterface = this.ifaceResolver.findLogicalById(currentNodeId, egressInterfaceId);
      if (egressInterface) {
        const subnetInterface = routerInterfaces.find((iface) =>
          interfaceMatchesTarget(
            iface,
            interfaceAddress(egressInterface, packet.frame.payload.dstIp),
          ),
        );
        if (subnetInterface) return subnetInterface.macAddress;
      }
    }

    const sourceIp = packet.frame.payload.srcIp;
    const ingressFacingInterface = routerInterfaces.find((iface) =>
      interfaceMatchesTarget(iface, sourceIp),
    );
    // A host's gateway behind VRRP is the virtual address, unless it sends to
    // one of the router's own addresses.
    const gatewayVip = ingressFacingInterface?.vrrp?.virtualIp;
    if (gatewayVip && !addresses.ownsIp(routerNode, dstIp)) {
      const gatewayMac = addresses.vrrpMacFor(routerNode, gatewayVip);
      if (gatewayMac) return gatewayMac;
    }

    return ingressFacingInterface?.macAddress ?? routerInterfaces[0]?.macAddress ?? null;
  }

  resolveDstMac(
    currentNodeId: string,
    nextNodeId: string,
    egressInterfaceId: string | undefined,
    packet: InFlightPacket,
    failureState: FailureState,
    nextHopIp?: string,
  ): string | null {
    const destinationNode = this.resolveEffectiveLayer2Destination(
      currentNodeId,
      nextNodeId,
      packet,
      failureState,
      nextHopIp,
    );

    if (!destinationNode) return null;

    if (destinationNode.data.role === 'router') {
      return (
        this.resolveRouterMac(
          currentNodeId,
          destinationNode.id,
          packet,
          failureState,
          egressInterfaceId,
          nextHopIp,
        ) ?? deriveDeterministicMac(destinationNode.id)
      );
    }

    if (destinationNode.data.role === 'client' || destinationNode.data.role === 'server') {
      return this.resolveEndpointMac(destinationNode.id);
    }

    return null;
  }
}
