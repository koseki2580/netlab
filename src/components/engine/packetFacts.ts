import { isNeighborLookupHop, type PacketHop } from '../../types/simulation';
import type { CanvasPacket } from './canvasEngine';
import type { HopBubble, PacketStop } from './packetStory';

/**
 * The header facts a packet carries on the diagram (REQ-707, REQ-708): the TTL
 * it reaches each device with, and what a router changes before it sends the
 * packet on. A learner who saw only a dot move had to read the TTL and the MAC
 * addresses out of a panel, hop by hop.
 */

/** What a device did to the TTL. */
export interface TtlChange {
  /** The device's place on the drawn route. */
  routeIndex: number;
  from: number;
  /** 0 where the router dropped the packet for it. */
  to: number;
  /** True for the packet that was sent, false for its reply or the error about it. */
  outbound: boolean;
}

export interface PacketFacts {
  /** IPv6 names the field Hop Limit (RFC 8200). */
  field: 'TTL' | 'Hop Limit';
  /** The TTL on the way into each device of the route; null for an ARP or NDP frame. */
  arriving: (number | null)[];
  /** The TTL the packet has at a device when it is not the one it arrived with. */
  resting: Record<number, number>;
  changes: TtlChange[];
}

/** One of the packet's own hops, placed on the story's route. */
export interface PlacedHop {
  hop: PacketHop;
  /** Where on the route the hop happens. */
  routeIndex: number;
  /** Where on the route the packet first got to the device, before any lookup it made there. */
  arrivedAt: number;
  outbound: boolean;
}

const TTL_DROPS = new Set(['ttl-exceeded', 'ttl-expired']);

/** The packet's own hops before or after one, up to where another packet begins. */
function neighbourHop(
  hops: readonly PacketHop[],
  index: number,
  step: 1 | -1,
): PacketHop | undefined {
  const here = hops[index]!;
  if (step === -1 && here.event === 'create') return undefined;
  for (let at = index + step; at >= 0 && at < hops.length; at += step) {
    const hop = hops[at]!;
    if (step === 1 && hop.event === 'create') return undefined;
    if (!isNeighborLookupHop(hop) && hop.nodeId !== here.nodeId) return hop;
    if (step === -1 && hop.event === 'create') return undefined;
  }
  return undefined;
}

function ttlChangeAt(
  hops: readonly PacketHop[],
  index: number,
): { from: number; to: number } | null {
  const hop = hops[index]!;
  if (hop.event === 'drop' && TTL_DROPS.has(hop.reason ?? '')) {
    return { from: Math.max(hop.ttl, 1), to: 0 };
  }
  if (hop.event !== 'forward') return null;
  const next = neighbourHop(hops, index, 1);
  return next && next.ttl < hop.ttl ? { from: hop.ttl, to: next.ttl } : null;
}

/** The new frame a router puts the packet in: both MAC addresses are new (RFC 1812 §5.2). */
export function newFrameBubble(hops: readonly PacketHop[], index: number): HopBubble | null {
  const hop = hops[index]!;
  if (hop.event !== 'forward' || !hop.srcMac || !hop.dstMac) return null;
  const before = neighbourHop(hops, index, -1);
  if (!before?.srcMac || before.srcMac === hop.srcMac) return null;
  return {
    kind: 'rewrite',
    nodeId: hop.nodeId,
    key: 'simulation.packetStory.newFrame',
    params: { src: hop.srcMac, dst: hop.dstMac },
  };
}

function fieldOf(hop: PacketHop): PacketFacts['field'] {
  return hop.srcIp.includes(':') ? 'Hop Limit' : 'TTL';
}

/**
 * The facts of a journey, and the waits that let each change be read. `say`
 * gives the bubble a hop already earns (an address rewrite), which is said
 * rather than the new frame: one device says one thing.
 */
export function journeyFacts(
  hops: readonly PacketHop[],
  placed: readonly PlacedHop[],
  route: readonly string[],
  stops: readonly PacketStop[],
  say: (hop: PacketHop) => HopBubble | null,
): { facts: PacketFacts | null; stops: PacketStop[] } {
  const first = placed[0];
  if (!first) return { facts: null, stops: [...stops] };
  const facts: PacketFacts = {
    field: fieldOf(first.hop),
    arriving: route.map(() => null),
    resting: {},
    changes: [],
  };
  const waits = new Map(stops.map((stop) => [stop.routeIndex, stop]));
  const seen = new Set<number>();
  placed.forEach(({ hop, routeIndex, arrivedAt, outbound }, order) => {
    if (!seen.has(arrivedAt)) {
      seen.add(arrivedAt);
      facts.arriving[arrivedAt] = hop.ttl;
    }
    // Back at the device its question came from, the packet is as it was.
    if (routeIndex !== arrivedAt || (order > 0 && hop.event === 'create')) {
      facts.resting[routeIndex] = hop.ttl;
    }
    const index = hops.indexOf(hop);
    const change = ttlChangeAt(hops, index);
    if (change && !facts.changes.some((known) => known.routeIndex === routeIndex)) {
      facts.changes.push({ routeIndex, ...change, outbound });
    }
    const reply = order > 0 && hop.event === 'create' && !waits.has(routeIndex);
    const bubble: HopBubble | null = reply
      ? {
          kind: 'rewrite',
          nodeId: hop.nodeId,
          key: 'simulation.packetStory.newPacket',
          params: { ttl: `${facts.field} ${hop.ttl}` },
        }
      : ((hop.natTranslation ? say(hop) : null) ?? newFrameBubble(hops, index));
    if ((change || bubble) && !waits.has(routeIndex)) {
      waits.set(routeIndex, {
        routeIndex,
        bubbles: bubble ? [bubble] : [],
        copies: [],
        facts: outbound ? 'first' : 'again',
      });
    }
  });
  return { facts, stops: [...waits.values()].sort((a, b) => a.routeIndex - b.routeIndex) };
}

/** The facts of one hop being shown: the packet comes to the device, and what changes there. */
export function hopFacts(
  hops: readonly PacketHop[],
  index: number,
  route: readonly string[],
): PacketFacts {
  const hop = hops[index]!;
  const own = !isNeighborLookupHop(hop);
  const change = own ? ttlChangeAt(hops, index) : null;
  return {
    field: fieldOf(hop),
    arriving: route.map(() => (own ? hop.ttl : null)),
    resting: {},
    changes: change ? [{ routeIndex: route.length - 1, ...change, outbound: true }] : [],
  };
}

/** The same facts on the drawn route, where a collapsed area stands for its devices. */
export function drawnFacts(
  facts: PacketFacts,
  drawnIndex: readonly (number | null)[],
  length: number,
): PacketFacts {
  const drawn: PacketFacts = {
    field: facts.field,
    arriving: Array.from({ length }, () => null),
    resting: {},
    changes: [],
  };
  const seen = new Set<number>();
  drawnIndex.forEach((at, index) => {
    if (at === null) return;
    if (!seen.has(at)) {
      seen.add(at);
      drawn.arriving[at] = facts.arriving[index] ?? null;
    }
    const resting = facts.resting[index];
    if (resting !== undefined) drawn.resting[at] = resting;
  });
  for (const change of facts.changes) {
    const at = drawnIndex[change.routeIndex];
    if (at == null) continue;
    const known = drawn.changes.find((candidate) => candidate.routeIndex === at);
    if (known) known.to = change.to;
    else drawn.changes.push({ ...change, routeIndex: at });
  }
  return drawn;
}

function changeText(field: string, change: TtlChange): string {
  return `${field} ${change.from}→${change.to}${change.to === 0 ? ' ✗' : ''}`;
}

/** What the tag on the packet reads: on its way into a device, or while it is at it. */
export function factTag(facts: PacketFacts, index: number, when: 'arriving' | 'at'): string | null {
  if (when === 'at') {
    const change = facts.changes.find((candidate) => candidate.routeIndex === index);
    if (change) return changeText(facts.field, change);
  }
  const value = (when === 'at' ? facts.resting[index] : undefined) ?? facts.arriving[index] ?? null;
  return value === null ? null : `${facts.field} ${value}`;
}

/**
 * What stays on the diagram once the packet rests: at each device the sent
 * packet passed, what its TTL lost there. The device the packet rests on has
 * the packet's own tag.
 */
export function factTrail(packet: CanvasPacket): { nodeId: string; text: string }[] {
  const { facts, route } = packet;
  if (!facts) return [];
  const restsOn = route[route.length - 1];
  return facts.changes
    .filter((change) => change.outbound && route[change.routeIndex] !== restsOn)
    .map((change) => ({
      nodeId: route[change.routeIndex]!,
      text: changeText(facts.field, change),
    }));
}
