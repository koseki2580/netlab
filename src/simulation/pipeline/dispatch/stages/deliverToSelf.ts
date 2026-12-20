import { isMulticastIp } from '../../../../types/multicast';
import { Reassembler } from '../../../Reassembler';
import {
  appendDropHop,
  appendHop,
  breakWith,
  BROADCAST_IP,
  continueWith,
  type HopContext,
  type StageResult,
} from './_shared';

/**
 * An echo request meant for another device with this one's address, framed to
 * this one's MAC: it cannot tell, and answers (REQ-637). Anything else meant
 * for the other one finds nothing here that waits for it.
 */
function isEchoForTwin(ctx: HopContext): boolean {
  const { node, transport, ipPacket } = ctx.hop;
  const { addresses, ifaceResolver } = ctx.deps;
  const meantFor = ifaceResolver.findNode(ctx.workingPacket.dstNodeId);
  if (!meantFor || !('type' in transport) || transport.type !== 8) return false;
  const ownMac =
    node.data.role === 'router'
      ? ifaceResolver.getLogical(node).find((iface) => iface.ipAddress === ipPacket.dstIp)
          ?.macAddress
      : addresses.endpointMac(node);
  return ctx.workingPacket.frame.dstMac === ownMac && addresses.ownsIp(meantFor, ipPacket.dstIp);
}

/**
 * A frame to the VRRP virtual MAC for the virtual address this router holds as
 * master: it is the router's own, whichever router the sender meant (RFC 9568 §6.4.3).
 */
function isForVirtualRouter(ctx: HopContext): boolean {
  const { node, ipPacket } = ctx.hop;
  const virtualMac = ctx.deps.addresses.vrrpMacFor(node, ipPacket.dstIp);
  return virtualMac !== null && ctx.workingPacket.frame.dstMac === virtualMac;
}

export function runDeliverToSelfStage(ctx: HopContext): StageResult {
  const node = ctx.hop.node;
  const hopBase = ctx.hop.base;
  const ipPacket = ctx.hop.ipPacket ?? ctx.workingPacket.frame.payload;

  if (
    ipPacket.dstIp === BROADCAST_IP &&
    ctx.workingPacket.dstNodeId === ctx.current &&
    (node.data.dhcpServer != null || node.data.dhcpClient != null)
  ) {
    appendHop(ctx, { ...hopBase, event: 'deliver' }, ctx.workingPacket);
    return breakWith(ctx);
  }

  if (
    (ctx.workingPacket.dstNodeId === ctx.current ||
      isEchoForTwin(ctx) ||
      isForVirtualRouter(ctx)) &&
    node.data.role !== 'switch' &&
    ctx.deps.addresses.ownsIp(node, ipPacket.dstIp)
  ) {
    const isFragmentedPacket =
      ipPacket.identification !== undefined &&
      (ipPacket.flags?.mf === true || (ipPacket.fragmentOffset ?? 0) > 0);

    if (isFragmentedPacket) {
      const reassembler = ctx.shared.reassemblers.get(ctx.current) ?? new Reassembler();
      ctx.shared.reassemblers.set(ctx.current, reassembler);
      const reassembledPacket = reassembler.accept(ipPacket);

      if (!reassembledPacket) {
        appendHop(
          ctx,
          { ...hopBase, event: 'deliver', action: 'reassembly-pending' },
          ctx.workingPacket,
        );
        return breakWith(ctx);
      }

      const deliveredPacket = ctx.deps.frameMaterializer.withFrameFcs(
        ctx.deps.frameMaterializer.withIpv4HeaderChecksum({
          ...ctx.workingPacket,
          frame: {
            ...ctx.workingPacket.frame,
            payload: reassembledPacket,
          },
        }),
      );
      const fragmentCount = reassembler.getLastCompletedFragmentCount();
      appendHop(
        ctx,
        {
          ...hopBase,
          event: 'deliver',
          action: 'reassembly-complete',
          ...(fragmentCount != null ? { fragmentCount } : {}),
        },
        deliveredPacket,
      );
      return breakWith(ctx);
    }

    appendHop(ctx, { ...hopBase, event: 'deliver' }, ctx.workingPacket);
    return breakWith(ctx);
  }

  // A group address belongs to no single host, so `ownsIp` above can never
  // match one. What decides a multicast datagram's fate at a host is whether
  // that host joined the group: a member accepts it, and everyone else on the
  // segment discards it. Without this the packet fell through to forwarding,
  // where a host has no next hop, and every group datagram was reported as
  // "no route" — telling the learner the network could not reach a receiver
  // that had just joined and was one cable away.
  if (
    node.data.role !== 'switch' &&
    node.data.role !== 'router' &&
    isMulticastIp(ipPacket.dstIp) &&
    ctx.workingPacket.dstNodeId === ctx.current
  ) {
    if (ctx.deps.services.getJoinedGroups(ctx.current).includes(ipPacket.dstIp)) {
      appendHop(ctx, { ...hopBase, event: 'deliver' }, ctx.workingPacket);
      return breakWith(ctx);
    }
    appendDropHop(ctx, 'not-group-member', ctx.workingPacket);
    return breakWith(ctx);
  }

  return continueWith(ctx);
}
