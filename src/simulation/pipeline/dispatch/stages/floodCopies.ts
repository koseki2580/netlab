import { layerRegistry } from '../../../../registry/LayerRegistry';
import type { FloodTarget } from '../../../../types/layers';
import type { InFlightPacket } from '../../../../types/packets';
import type { FloodCopy } from '../../../../types/simulation';
import { topologyWithAddressView } from '../../../addressView';
import type { ForwardLoopShared } from '../ForwardingLoop';
import type { LoopContext } from './_shared';

/** The table of what switch `switchId` has learned, for this send. */
export function macTableFor(shared: ForwardLoopShared, switchId: string): Map<string, string> {
  shared.macTables ??= new Map();
  let table = shared.macTables.get(switchId);
  if (!table) {
    table = new Map();
    shared.macTables.set(switchId, table);
  }
  return table;
}

const notForMe = (base: Omit<FloodCopy, 'outcome'>): FloodCopy => ({
  ...base,
  outcome: 'discarded',
  reason: 'not-for-me',
});

/**
 * What becomes of each copy a switch sent out besides the one the trace
 * follows. A host or router throws a copy away: it was not for it. A switch
 * learns where the copy came from, then copies it on or sends it by a learned
 * port, and those copies are followed in turn. Nothing here adds a hop to the
 * trace; the copies are listed on the hop of the switch that made them.
 */
export async function followCopies(
  ctx: LoopContext,
  fromNodeId: string,
  targets: readonly FloodTarget[],
  visited: Set<string>,
  arrived?: (target: FloodTarget) => void,
): Promise<FloodCopy[]> {
  const out: FloodCopy[] = [];
  for (const target of targets) {
    const base = {
      fromNodeId,
      toNodeId: target.nextNodeId,
      edgeId: target.edgeId,
      egressPort: target.egressPort,
    };
    const node = ctx.deps.ifaceResolver.findNode(target.nextNodeId);
    const factory = node ? layerRegistry.getForwarder(node.data.layerId) : undefined;
    if (!node || node.data.role !== 'switch' || !factory || visited.has(node.id)) {
      if (node && node.data.role !== 'switch') arrived?.(target);
      out.push(notForMe(base));
      continue;
    }
    visited.add(node.id);
    const ingress = ctx.deps.portResolver.resolvePortFromEdge(node.id, target.edgeId, 'ingress');
    const packet = {
      ...target.packet,
      currentDeviceId: node.id,
      ingressPortId: ingress?.id ?? target.packet.ingressPortId,
    };
    const decision = await factory(
      node.id,
      topologyWithAddressView(ctx.deps.topology, ctx.deps.addresses),
    ).receive(packet, packet.ingressPortId ?? '', {
      neighbors: ctx.deps.getNeighborsFn(node.id, fromNodeId, ctx.shared.failureState),
      macTable: macTableFor(ctx.shared, node.id),
      ingressEdgeId: target.edgeId,
    });
    if (decision.action === 'flood') {
      out.push({ ...base, outcome: 'flooded' });
      const onward = decision.forward ? [decision.forward, ...decision.copies] : decision.copies;
      out.push(...(await followCopies(ctx, node.id, onward, visited, arrived)));
    } else if (decision.action === 'forward') {
      out.push({ ...base, outcome: 'forwarded' });
      out.push(...(await followCopies(ctx, node.id, [decision], visited, arrived)));
    } else if (decision.action === 'drop') {
      out.push({ ...base, outcome: 'dropped', reason: decision.reason });
    } else {
      out.push(notForMe(base));
    }
  }
  return out;
}

/**
 * A frame of an ARP exchange. The exchange is not the packet waiting behind it:
 * the switches steer the question by the address it asks for, and the answer by
 * the asker's. Steered by the waiting packet's destination, a question for the
 * gateway went toward a host of another VLAN and was dropped there, so nothing
 * was learned.
 */
const packetFor = (
  ctx: LoopContext,
  frame: InFlightPacket['frame'],
  srcMac: string,
  dstMac: string,
  dstNodeId: string,
  dstIp: string | undefined,
): InFlightPacket => ({
  ...ctx.workingPacket,
  dstNodeId,
  frame: {
    ...frame,
    srcMac,
    dstMac,
    payload: dstIp ? { ...frame.payload, dstIp } : frame.payload,
  },
});

const BROADCAST_MAC = 'ff:ff:ff:ff:ff:ff';

/** Who asks whom in an ARP exchange, and the link the question leaves by. */
export interface ArpLeg {
  readonly senderId: string;
  readonly senderMac: string;
  readonly targetId: string;
  readonly targetMac: string;
  readonly nextNodeId: string;
  readonly edgeId: string;
  /** Where the question goes: broadcast for ARP, the solicited-node group's MAC for NDP. */
  readonly requestMac?: string;
  /** The address asked for, and the asker's: what the switches steer the question and answer by. */
  readonly targetIp?: string | undefined;
  readonly senderIp?: string | undefined;
}

/** Where an ARP request went. */
export interface ArpHeard {
  /**
   * Its copies that reached a device other than the one asked (and past the
   * first link, which the trace already draws).
   */
  readonly copies: FloodCopy[];
  /** Every copy, the ones above included. */
  readonly all: readonly FloodCopy[];
  /** The question as it reached each host and router, by device id. */
  readonly arrivals: ReadonlyMap<string, FloodTarget>;
}

/**
 * An ARP exchange through the switches between the two devices. The request
 * is a broadcast: it is copied through them, and each learns where the asker
 * is. The reply goes back by what they learned, and each learns where the
 * answerer is.
 */
export async function passArpThroughSwitches(ctx: LoopContext, leg: ArpLeg): Promise<ArpHeard> {
  // The question leaves framed as the asker sends it (a router sub-interface's tag included).
  const arrivals = new Map<string, FloodTarget>();
  const request = await followCopies(
    ctx,
    leg.senderId,
    [
      {
        nextNodeId: leg.nextNodeId,
        edgeId: leg.edgeId,
        egressPort: '',
        packet: packetFor(
          ctx,
          ctx.workingPacket.frame,
          leg.senderMac,
          leg.requestMac ?? BROADCAST_MAC,
          leg.targetId,
          leg.targetIp,
        ),
      },
    ],
    new Set([leg.senderId]),
    (target) => {
      if (!arrivals.has(target.nextNodeId)) arrivals.set(target.nextNodeId, target);
    },
  );
  await passArpAnswer(ctx, leg, request, arrivals, leg.targetId, leg.targetMac);
  return {
    copies: request.filter(
      (copy) =>
        copy.toNodeId !== leg.targetId &&
        !(copy.fromNodeId === leg.senderId && copy.edgeId === leg.edgeId),
    ),
    all: request,
    arrivals,
  };
}

/** One holder's answer on its way back to the asker: the switches learn where the holder is. */
export async function passArpAnswer(
  ctx: LoopContext,
  leg: ArpLeg,
  request: readonly FloodCopy[],
  arrivals: ReadonlyMap<string, FloodTarget>,
  holderId: string,
  holderMac: string,
): Promise<void> {
  const asked = request.find((copy) => copy.toNodeId === holderId);
  if (!asked || asked.fromNodeId === leg.senderId) return;
  // The answer goes back on the same cable in the same VLAN: framed as the
  // question reached the answerer (untagged on an access port, tagged by a
  // router sub-interface on a trunk). Carrying the waiting packet's tag
  // instead, a host's answer was refused at its access port, and a router's
  // untagged one was learned in the trunk's native VLAN.
  await followCopies(
    ctx,
    holderId,
    [
      {
        nextNodeId: asked.fromNodeId,
        edgeId: asked.edgeId,
        egressPort: '',
        packet: packetFor(
          ctx,
          arrivals.get(holderId)?.packet.frame ?? ctx.workingPacket.frame,
          holderMac,
          leg.senderMac,
          leg.senderId,
          leg.senderIp,
        ),
      },
    ],
    new Set([holderId]),
  );
}
