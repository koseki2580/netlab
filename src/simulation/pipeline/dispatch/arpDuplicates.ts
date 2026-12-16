/**
 * Several devices on one segment hold the address an ARP request asks for
 * (REQ-637). Each of them answers, and the asker keeps the answer it processed
 * last: RFC 826 has it overwrite the entry it already has. Loaded only when
 * that happens, so it stays out of the engine's own bundle.
 */
import { interfaceMatchesTarget } from '../../../layers/l3-network/logicalInterfaces';
import type { FloodCopy } from '../../../types/simulation';
import { arpKey } from './ArpDispatcher';
import { recordArpEntry, type RoutedContext } from './stages/_shared';
import { passArpAnswer, type ArpHeard, type ArpLeg } from './stages/floodCopies';

interface Holder {
  readonly nodeId: string;
  readonly mac: string;
}

/** The MAC `nodeId` answers with for `ip` on the asker's segment, or null when it does not answer. */
function answersWith(
  ctx: RoutedContext,
  nodeId: string,
  ip: string,
  askerIp: string,
): string | null {
  const { ifaceResolver, addresses } = ctx.deps;
  const node = ifaceResolver.findNode(nodeId);
  if (!node || !addresses.ownsIp(node, ip) || addresses.hasReservedAddress(node)) return null;
  if (ctx.shared.failureState.downNodeIds.has(nodeId)) return null;
  if (node.data.role !== 'router') return addresses.endpointMac(node);
  // A router answers for the interface that is on this segment, not for its other ones.
  const side = ifaceResolver
    .getLogical(node)
    .find((iface) => iface.ipAddress === ip && interfaceMatchesTarget(iface, askerIp));
  return side?.macAddress ?? null;
}

/** How many links the question crossed to each device. */
function distances(leg: ArpLeg, request: readonly FloodCopy[]): Map<string, number> {
  const away = new Map([[leg.senderId, 0]]);
  // A copy is listed after the one that brought the question to its switch.
  for (const copy of request) {
    if (!away.has(copy.toNodeId)) {
      away.set(copy.toNodeId, (away.get(copy.fromNodeId) ?? 0) + 1);
    }
  }
  return away;
}

/**
 * Rewrites the exchange just recorded, whose last hop is the one answer, as
 * every holder's: the nearest first, then in the order the topology lists
 * them. On a real network that order is a race; here it is always the same.
 * Returns the copies of the question that nobody answered.
 */
export async function everyHolderAnswers(
  ctx: RoutedContext,
  leg: ArpLeg,
  heard: ArpHeard,
  targetIp: string,
): Promise<FloodCopy[]> {
  const { topology, arpDispatcher, traceRecorder } = ctx.deps;
  const { hops, snapshots } = ctx.shared;
  const senderIp = leg.senderIp ?? '';
  const away = distances(leg, heard.all);
  const macs = new Set([leg.targetMac]);
  const holders: Holder[] = topology.nodes
    .flatMap((node): Holder[] => {
      if (node.id === leg.targetId) return [{ nodeId: node.id, mac: leg.targetMac }];
      if (node.id === leg.senderId || !heard.arrivals.has(node.id)) return [];
      const mac = answersWith(ctx, node.id, targetIp, senderIp);
      // One MAC shared as well (a virtual router address) is one answer, not a conflict.
      if (mac === null || macs.has(mac)) return [];
      macs.add(mac);
      return [{ nodeId: node.id, mac }];
    })
    .sort((left, right) => (away.get(left.nodeId) ?? 0) - (away.get(right.nodeId) ?? 0));
  const kept = holders[holders.length - 1];
  if (!kept || holders.length < 2) return heard.copies;

  hops.pop();
  if (traceRecorder.detailLevel === 'full') snapshots.pop();
  ctx.stepCounter -= 1;
  for (const holder of holders) {
    ctx.stepCounter = arpDispatcher.appendReply(
      holder,
      { nodeId: leg.senderId, ip: senderIp, mac: leg.senderMac },
      targetIp,
      leg.edgeId,
      ctx.workingPacket,
      ctx.stepCounter,
      hops,
      snapshots,
      ctx.baseTs,
    );
    if (holder.nodeId === leg.targetId) continue;
    await passArpAnswer(ctx, leg, heard.all, heard.arrivals, holder.nodeId, holder.mac);
    // The one asked learns the asker from the question, as the first holder did.
    if (senderIp) {
      ctx.shared.arpCache.set(arpKey(holder.nodeId, senderIp), leg.senderMac);
      recordArpEntry(ctx, holder.nodeId, senderIp, leg.senderMac);
    }
  }
  ctx.shared.arpCache.set(arpKey(leg.senderId, targetIp), kept.mac);
  recordArpEntry(ctx, leg.senderId, targetIp, kept.mac);
  ctx.routing.resolvedDstMac = kept.mac;
  return heard.copies.filter((copy) => !holders.some((holder) => holder.nodeId === copy.toNodeId));
}
