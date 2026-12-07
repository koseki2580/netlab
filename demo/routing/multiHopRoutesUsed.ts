import type { PacketTrace } from '../../src/types/simulation';

/** One router's forwarding decision on the way to the destination. */
export interface RouteUsed {
  readonly nodeId: string;
  readonly label: string;
  /** The hop's index in the trace: `selectHop(step)` marks the row in the route table. */
  readonly step: number;
  readonly destination: string;
  readonly nextHop: string;
}

/**
 * The route row each router used to forward `trace` toward `dstIp`, in path
 * order: the outbound leg only, up to the delivery or the drop (a router whose
 * TTL ran out forwarded nothing, so it used no row). REQ-487.
 */
export function routesUsedToward(trace: PacketTrace, dstIp: string): RouteUsed[] {
  const used: RouteUsed[] = [];
  for (const [index, hop] of trace.hops.entries()) {
    if (hop.dstIp !== dstIp) continue;
    if (hop.event === 'deliver' || hop.event === 'drop') break;
    const winner = hop.routingDecision?.winner;
    if (hop.event !== 'forward' || !winner) continue;
    used.push({
      nodeId: hop.nodeId,
      label: hop.nodeLabel,
      step: index,
      destination: winner.destination,
      nextHop: winner.nextHop,
    });
  }
  return used;
}
