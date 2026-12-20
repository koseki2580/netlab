import { clusterNodeId } from '../../areas/areaLod';
import type { NetworkArea } from '../../types/areas';
import {
  isNeighborLookupHop,
  packetLeg,
  type PacketHop,
  type PacketTrace,
  type SimulationState,
} from '../../types/simulation';
import type { CanvasPacket, CanvasPacketSource } from './canvasEngine';
import {
  drawnFacts,
  hopFacts,
  journeyFacts,
  newFrameBubble,
  type PacketFacts,
  type PlacedHop,
} from './packetFacts';

/**
 * What the canvas draws of a packet's journey: where the packet is, the way it
 * came, and what happened there in words.
 *
 * A learner who learns from the picture saw nothing move — only links turning
 * dashed — and the ARP question, the NAT rewrite and a drop lived in side
 * panels alone. This decides, from the simulation state, what the diagram
 * shows; the canvas only draws it. Kept free of React and the graph library so
 * the decisions can be tested on their own.
 */

/** Something that happened at a device, said in words rather than a code. */
export type HopBubbleKind =
  | 'arpRequest'
  | 'arpReply'
  | 'notForMe'
  | 'nat'
  | 'drop'
  | 'icmpError'
  | 'rewrite';

export interface HopBubble {
  kind: HopBubbleKind;
  /** The device the bubble points at. */
  nodeId: string;
  /** Catalogue key for the sentence. */
  key: string;
  params: Record<string, string>;
}

export interface PacketStory {
  /** Identifies this showing, so the canvas replays the motion only when it changes. */
  id: string;
  /** Where the packet rests: the device of the hop being shown. */
  at: string;
  /**
   * The devices the marker travels through before resting at `at`, in order,
   * ending with `at`. One entry means it simply appears there.
   */
  route: string[];
  /** True for a whole journey, false for one hop being shown. */
  journey: boolean;
  bubble: HopBubble | null;
  /**
   * Where the marker waits on its way, so what happened there can be read:
   * empty unless the journey shows the neighbour lookups (REQ-454).
   */
  stops: PacketStop[];
  /** The header facts shown with the packet; null unless asked for (REQ-707). */
  facts: PacketFacts | null;
  /**
   * For a whole journey, the furthest trace step the packet has got to on
   * reaching each device of `route` (REQ-749); absent for one hop being shown.
   */
  reached?: number[];
}

/** A wait on the way, at `route[routeIndex]`. */
export interface PacketStop {
  routeIndex: number;
  /** What is said while the marker waits, at the devices it happened at. */
  bubbles: HopBubble[];
  /**
   * Copies of a flooded frame, each sent from a device on the route to another
   * device while the marker travels to this stop, arriving with it.
   */
  copies: { from: string; to: string }[];
  /**
   * Set on a wait that shows what a device changed in the packet (REQ-708):
   * read for longer the first time than on the way back.
   */
  facts?: 'first' | 'again';
}

/** How a journey is told. */
export interface StoryOptions {
  /**
   * Play the ARP and NDP exchanges as part of an unstepped journey: to the
   * asked device and back, waiting with the question and the answer (REQ-454).
   */
  showNeighborLookups?: boolean;
  /** Show the TTL on the packet, and wait where a device changes it (REQ-707). */
  showPacketFacts?: boolean;
  /**
   * The devices and links, so a neighbour lookup to a device the packet does
   * not go to next travels along the links rather than straight (REQ-783).
   */
  topology?: StoryTopology;
}

/** The part of a topology a journey is told along. */
export interface StoryTopology {
  readonly nodes: readonly { readonly id: string; readonly data: { readonly role?: string } }[];
  readonly edges: readonly { readonly source: string; readonly target: string }[];
}

/** Drop reasons, as the forwarding pipeline names them, to the words for them. */
export const DROP_REASON_KEYS: Readonly<Record<string, string>> = {
  'no-route': 'simulation.packetStory.dropNoRoute',
  'ttl-exceeded': 'simulation.packetStory.dropTtl',
  'ttl-expired': 'simulation.packetStory.dropTtl',
  'node-down': 'simulation.packetStory.dropNodeDown',
  'link-failed': 'simulation.packetStory.dropLinkDown',
  'interface-down': 'simulation.packetStory.dropLinkDown',
  'acl-deny': 'simulation.packetStory.dropAcl',
  'acl-default-deny': 'simulation.packetStory.dropAcl',
  'acl-deny-explicit': 'simulation.packetStory.dropAcl',
  'queue-full': 'simulation.packetStory.dropQueueFull',
  'class-queue-full': 'simulation.packetStory.dropQueueFull',
  loss: 'simulation.packetStory.dropLoss',
  'next-hop-off-link': 'simulation.packetStory.dropNextHopOffLink',
  'reserved-address': 'simulation.packetStory.dropReservedAddress',
  'no-receiver': 'simulation.packetStory.dropNoReceiver',
  'not-group-member': 'simulation.packetStory.dropNotGroupMember',
  'no-egress-in-vlan': 'simulation.packetStory.dropNoEgressInVlan',
};

const DROP_FALLBACK_KEY = 'simulation.packetStory.dropOther';

/** An address with its port, when the packet has one. */
function endpoint(ip: string, port: number | undefined): string {
  return typeof port === 'number' && port > 0 ? `${ip}:${port}` : ip;
}

/** The sentence a hop earns on the diagram, or null when there is nothing to say. */
export function bubbleForHop(hop: PacketHop): HopBubble | null {
  const at = { nodeId: hop.nodeId };
  if (hop.event === 'drop') {
    return {
      kind: 'drop',
      ...at,
      key: DROP_REASON_KEYS[hop.reason ?? ''] ?? DROP_FALLBACK_KEY,
      // A reason with no key here keeps its code: the canvas may load words for it.
      params: { reason: hop.reason ?? '' },
    };
  }
  const nat = hop.natTranslation;
  if (nat) {
    // Said for the field that changed, not the translation's type: the reply a
    // source NAT puts back has its destination restored (REQ-590).
    const srcChanged = nat.preSrcIp !== nat.postSrcIp || nat.preSrcPort !== nat.postSrcPort;
    const dstChanged = nat.preDstIp !== nat.postDstIp || nat.preDstPort !== nat.postDstPort;
    const source = srcChanged !== dstChanged ? srcChanged : nat.type === 'snat';
    return source
      ? {
          kind: 'nat',
          ...at,
          key: 'simulation.packetStory.natSource',
          params: {
            from: endpoint(nat.preSrcIp, nat.preSrcPort),
            to: endpoint(nat.postSrcIp, nat.postSrcPort),
          },
        }
      : {
          kind: 'nat',
          ...at,
          key: 'simulation.packetStory.natDestination',
          params: {
            from: endpoint(nat.preDstIp, nat.preDstPort),
            to: endpoint(nat.postDstIp, nat.postDstPort),
          },
        };
  }
  const arp = hop.arpFrame?.payload;
  if (hop.event === 'arp-request') {
    return {
      kind: 'arpRequest',
      ...at,
      key: 'simulation.packetStory.arpRequest',
      params: { ip: arp?.targetIp ?? hop.dstIp },
    };
  }
  if (hop.event === 'arp-reply') {
    return {
      kind: 'arpReply',
      ...at,
      key: 'simulation.packetStory.arpReply',
      params: { mac: arp?.senderMac ?? hop.srcMac ?? '' },
    };
  }
  // NDP asks and answers the same question for IPv6 (REQ-191).
  const nd = hop.ndpFrame;
  if (nd) {
    return hop.event === 'ndp-solicit'
      ? {
          kind: 'arpRequest',
          ...at,
          key: 'simulation.packetStory.arpRequest',
          params: { ip: nd.payload.payload.targetAddress },
        }
      : {
          kind: 'arpReply',
          ...at,
          key: 'simulation.packetStory.arpReply',
          params: { mac: nd.srcMac },
        };
  }
  return null;
}

/** An ARP or NDP exchange happens beside the packet's path, not along it. */
function isOnPath(hop: PacketHop): boolean {
  return !isNeighborLookupHop(hop);
}

export type StoryState = Pick<
  SimulationState,
  'traces' | 'currentTraceId' | 'currentStep' | 'selectedHop'
>;

/** A copy of a flooded question that a device threw away, said where it landed. */
function notForMeBubble(nodeId: string): HopBubble {
  return { kind: 'notForMe', nodeId, key: 'simulation.packetStory.notForMe', params: {} };
}

function pushNode(route: string[], nodeId: string): void {
  if (route[route.length - 1] !== nodeId) route.push(nodeId);
}

/** A leg of the journey as told: its route, its waits, and its own hops placed on the route. */
interface ToldLeg {
  route: string[];
  stops: PacketStop[];
  placed: Omit<PlacedHop, 'outbound'>[];
}

/**
 * The devices a question from `asker` crosses to reach `asked`: the way the
 * packet itself goes there next, which runs through the same switches; else
 * the shortest way over the links through devices that are neither routers nor
 * hosts (REQ-783); the two devices alone when there is neither.
 */
function wayBetween(
  onPath: readonly PacketHop[],
  asker: string,
  asked: string,
  topology?: StoryTopology,
): string[] {
  const ids: string[] = [];
  for (const candidate of onPath) pushNode(ids, candidate.nodeId);
  const start = ids.indexOf(asker);
  const end = start < 0 ? -1 : ids.indexOf(asked, start + 1);
  if (end >= 0) return ids.slice(start, end + 1);
  return (topology && segmentWay(topology, asker, asked)) ?? [asker, asked];
}

const ENDPOINT_ROLES = new Set(['router', 'client', 'server']);

/** The shortest way from `from` to `to` over the links, crossing only devices a frame passes through. */
function segmentWay(topology: StoryTopology, from: string, to: string): string[] | null {
  const role = new Map(topology.nodes.map((node) => [node.id, node.data.role]));
  const cameFrom = new Map<string, string>([[from, from]]);
  const queue = [from];
  while (queue.length > 0) {
    const at = queue.shift()!;
    if (at === to) {
      const way = [to];
      while (way[0] !== from) way.unshift(cameFrom.get(way[0]!)!);
      return way;
    }
    if (at !== from && ENDPOINT_ROLES.has(role.get(at) ?? '')) continue;
    for (const edge of topology.edges) {
      const next = edge.source === at ? edge.target : edge.target === at ? edge.source : null;
      if (next === null || cameFrom.has(next)) continue;
      cameFrom.set(next, at);
      queue.push(next);
    }
  }
  return null;
}

/** The whole journey with each neighbour lookup gone to and come back from. */
function journeyWithLookups(leg: readonly PacketHop[], topology?: StoryTopology): ToldLeg {
  const route: string[] = [];
  const stops: PacketStop[] = [];
  const placed: ToldLeg['placed'] = [];
  // Where the packet got to the device that now asks for a neighbour.
  let arrivedAt: number | null = null;
  const stopHere = (bubbles: HopBubble[], copies: PacketStop['copies'] = []) => {
    const routeIndex = route.length - 1;
    const last = stops[stops.length - 1];
    if (last?.routeIndex === routeIndex) {
      last.bubbles.push(...bubbles);
      last.copies.push(...copies);
    } else stops.push({ routeIndex, bubbles, copies });
  };
  // The question being answered: the way back the answer takes.
  let asked: { way: string[] } | null = null;
  leg.forEach((hop, index) => {
    const bubble = bubbleForHop(hop);
    if (hop.event === 'arp-request' || hop.event === 'ndp-solicit') {
      pushNode(route, hop.nodeId);
      arrivedAt ??= route.length - 1;
      if (bubble) stopHere([bubble]);
      if (!hop.toNodeId) return;
      const way = wayBetween(
        leg.slice(index + 1).filter(isOnPath),
        hop.nodeId,
        hop.toNodeId,
        topology,
      );
      for (const id of way.slice(1)) pushNode(route, id);
      const copies = (hop.flood?.copies ?? []).filter((copy) => way.includes(copy.fromNodeId));
      stopHere(
        copies
          .filter((copy) => copy.outcome === 'discarded')
          .map((copy) => notForMeBubble(copy.toNodeId)),
        copies.map((copy) => ({ from: copy.fromNodeId, to: copy.toNodeId })),
      );
      asked = { way };
      return;
    }
    if (hop.event === 'arp-reply' || hop.event === 'ndp-advert') {
      // A further answer to a question already answered (REQ-637): the flooded
      // question reached this device too, so the packet goes there first.
      const way =
        asked?.way ??
        (hop.toNodeId
          ? wayBetween(leg.slice(index + 1).filter(isOnPath), hop.toNodeId, hop.nodeId, topology)
          : [hop.nodeId]);
      if (!asked) for (const id of way) pushNode(route, id);
      pushNode(route, hop.nodeId);
      if (bubble) stopHere([bubble]);
      for (const id of [...way].reverse().slice(1)) pushNode(route, id);
      asked = null;
      return;
    }
    pushNode(route, hop.nodeId);
    const routeIndex = route.length - 1;
    placed.push({ hop, routeIndex, arrivedAt: arrivedAt ?? routeIndex });
    arrivedAt = null;
  });
  // A wait that says nothing (a question no copy of which was thrown away
  // waits for its answer's bubble) is not kept.
  return { route, stops: stops.filter((stop) => stop.bubbles.length > 0), placed };
}

/**
 * What to draw for the current state.
 *
 * - A hop is being shown (stepped to, or picked in the timeline): the packet
 *   travels from the device it came from to that hop's device, and the hop's
 *   event is said there.
 * - A packet was sent and nobody has stepped yet — the beginner course, and
 *   lessons whose button sends at once: the packet travels the whole way and
 *   rests where it ended. What that journey is remembered for is said where it
 *   happened: a drop, else an address rewrite. A drop a router answered with
 *   an ICMP error waits there, and the error goes back to the sender (REQ-510).
 */
export function packetStoryFrom(
  state: StoryState,
  { showNeighborLookups = false, showPacketFacts = false, topology }: StoryOptions = {},
): PacketStory | null {
  const trace = state.traces.find((candidate) => candidate.packetId === state.currentTraceId);
  if (!trace || trace.hops.length === 0) return null;

  const hop =
    state.selectedHop ?? (state.currentStep >= 0 ? trace.hops[state.currentStep] : undefined);
  if (hop) {
    const from = hop.fromNodeId && hop.fromNodeId !== hop.nodeId ? hop.fromNodeId : null;
    const route = from ? [from, hop.nodeId] : [hop.nodeId];
    const index = showPacketFacts ? trace.hops.findIndex((other) => other.step === hop.step) : -1;
    return {
      id: `${trace.packetId}:${hop.step}`,
      at: hop.nodeId,
      route,
      journey: false,
      bubble: bubbleForHop(hop) ?? (index >= 0 ? newFrameBubble(trace.hops, index) : null),
      stops: [],
      facts: index >= 0 ? hopFacts(trace.hops, index, route) : null,
    };
  }

  const leg = packetLeg(trace);
  const tell = showNeighborLookups
    ? (told: readonly PacketHop[]) => journeyWithLookups(told, topology)
    : plainJourney;
  const { route, stops, placed: sent } = tell(leg);
  const replyFrom = sent.findIndex(({ hop: own }, at) => at > 0 && own.event === 'create');
  const placed: PlacedHop[] = sent.map((own, at) => ({
    ...own,
    outbound: replyFrom < 0 || at < replyFrom,
  }));
  const withFacts = (told: PacketStop[]) =>
    showPacketFacts
      ? journeyFacts(trace.hops, placed, route, told, bubbleForHop)
      : { facts: null, stops: told };
  const last = leg[leg.length - 1]!;
  if (route.length === 0) route.push(last.nodeId);
  const reply = icmpErrorLeg(trace, leg);
  if (reply) {
    // The packet waits where it was dropped, then its ICMP error goes back (REQ-510).
    const drop = bubbleForHop(last)!;
    const dropAt = route.length - 1;
    const waiting = stops[stops.length - 1];
    if (waiting?.routeIndex === dropAt) waiting.bubbles.push(drop);
    else stops.push({ routeIndex: dropAt, bubbles: [drop], copies: [] });
    const back = tell(reply);
    const at: number[] = [];
    for (const id of back.route) {
      pushNode(route, id);
      at.push(route.length - 1);
    }
    for (const stop of back.stops) stops.push({ ...stop, routeIndex: at[stop.routeIndex]! });
    for (const own of back.placed) {
      placed.push({
        hop: own.hop,
        routeIndex: at[own.routeIndex]!,
        arrivedAt: at[own.arrivedAt]!,
        outbound: false,
      });
    }
    const end = reply[reply.length - 1]!;
    return {
      id: `${trace.packetId}:journey`,
      at: route[route.length - 1]!,
      route,
      journey: true,
      bubble: end.event === 'drop' ? bubbleForHop(end) : icmpErrorBubble(last, reply[0]!, end),
      ...withFacts(stops),
      reached: reachedAlong(route.length, placed),
    };
  }
  const drop = last.event === 'drop' ? bubbleForHop(last) : null;
  const rewrite = trace.hops.find((candidate) => candidate.natTranslation);
  return {
    id: `${trace.packetId}:journey`,
    at: route[route.length - 1]!,
    route,
    journey: true,
    bubble: drop ?? (rewrite ? bubbleForHop(rewrite) : null),
    ...withFacts(stops),
    reached: reachedAlong(route.length, placed),
  };
}

/** The furthest step placed at or before each device of a route of `length` devices; -1 before any. */
function reachedAlong(length: number, placed: readonly PlacedHop[]): number[] {
  const reached = new Array<number>(length).fill(-1);
  for (const { hop, routeIndex } of placed) {
    reached[routeIndex] = Math.max(reached[routeIndex] ?? -1, hop.step);
  }
  for (let index = 1; index < length; index += 1) {
    reached[index] = Math.max(reached[index]!, reached[index - 1]!);
  }
  return reached;
}

/**
 * The ICMP error a router sent back about the packet it dropped (RFC 792), as
 * the engine merges it in after the drop: hops that begin with the dropping
 * device creating it. Null when the drop sent nothing back.
 */
function icmpErrorLeg(trace: PacketTrace, leg: readonly PacketHop[]): PacketHop[] | null {
  const drop = leg[leg.length - 1];
  if (drop?.event !== 'drop' || !drop.icmpGenerated) return null;
  const rest = trace.hops.slice(leg.length);
  const first = rest[0];
  if (first?.event !== 'create' || first.nodeId !== drop.nodeId) return null;
  return packetLeg({ hops: rest });
}

/** The ICMP message each reported drop sends back. */
const ICMP_ERROR_KEYS: Readonly<Record<string, string>> = {
  'ttl-exceeded': 'simulation.packetStory.icmpBackTimeExceeded',
  'ttl-expired': 'simulation.packetStory.icmpBackTimeExceeded',
  'fragmentation-needed': 'simulation.packetStory.icmpBackFragNeeded',
};

/**
 * Where the ICMP error arrived: which message, from which router (with the
 * address it sent the error from, REQ-592), to which device.
 */
function icmpErrorBubble(drop: PacketHop, sent: PacketHop, end: PacketHop): HopBubble {
  const key = ICMP_ERROR_KEYS[drop.reason ?? ''] ?? 'simulation.packetStory.icmpBackUnreachable';
  return {
    kind: 'icmpError',
    nodeId: end.nodeId,
    key,
    params: {
      router: sent.srcIp ? `${drop.nodeLabel} (${sent.srcIp})` : drop.nodeLabel,
      host: end.nodeLabel,
      ...(drop.nextHopMtu !== undefined ? { mtu: String(drop.nextHopMtu) } : {}),
    },
  };
}

/** The devices the packet itself passes, the neighbour lookups left out. */
function plainJourney(leg: readonly PacketHop[]): ToldLeg {
  const route: string[] = [];
  const placed: ToldLeg['placed'] = [];
  for (const hop of leg.filter(isOnPath)) {
    pushNode(route, hop.nodeId);
    placed.push({ hop, routeIndex: route.length - 1, arrivedAt: route.length - 1 });
  }
  return { route, stops: [], placed };
}

/**
 * How far the packet has got at each drawn device: a device off the drawing
 * counts at the next drawn device the packet reaches.
 */
function drawnReached(
  reached: readonly number[],
  drawnIndex: readonly (number | null)[],
  length: number,
): number[] {
  const drawn = new Array<number>(length).fill(-1);
  let furthest = -1;
  reached.forEach((step, index) => {
    furthest = Math.max(furthest, step);
    const at = drawnIndex[index];
    if (at != null) drawn[at] = Math.max(drawn[at]!, furthest);
  });
  return drawn;
}

/**
 * The story placed on what is on screen: a device folded into a collapsed area
 * is drawn as that area, and a packet whose devices are all off the drawing is
 * not drawn.
 */
export function canvasPacketFrom(
  source: CanvasPacketSource,
  drawnIds: ReadonlySet<string>,
  topology?: StoryTopology,
): CanvasPacket | null {
  const story = packetStoryFrom(source.state, {
    showNeighborLookups: source.showNeighborLookups ?? false,
    showPacketFacts: source.showPacketFacts ?? false,
    ...(topology ? { topology } : {}),
  });
  if (!story) return null;
  const drawnId = (id: string): string | null => {
    if (drawnIds.has(id)) return id;
    const area = source.areas.find((candidate: NetworkArea) => candidate.devices.includes(id));
    const cluster = area ? clusterNodeId(area.id) : null;
    return cluster && drawnIds.has(cluster) ? cluster : null;
  };
  const route: string[] = [];
  // Where each device of the story's route is on the drawn one.
  const drawnIndex: (number | null)[] = [];
  for (const id of story.route) {
    const shown = drawnId(id);
    if (shown) pushNode(route, shown);
    drawnIndex.push(shown ? route.length - 1 : null);
  }
  if (route.length === 0) return null;
  const drawnBubble = (bubble: HopBubble): HopBubble | null => {
    const at = drawnId(bubble.nodeId);
    return at ? { ...bubble, nodeId: at } : null;
  };
  const stops: PacketStop[] = [];
  for (const stop of story.stops) {
    const routeIndex = drawnIndex[stop.routeIndex];
    if (routeIndex == null) continue;
    const bubbles = stop.bubbles
      .map(drawnBubble)
      .filter((bubble): bubble is HopBubble => bubble !== null);
    const copies = stop.copies.flatMap((copy) => {
      const from = drawnId(copy.from);
      const to = drawnId(copy.to);
      return from && to && from !== to ? [{ from, to }] : [];
    });
    const last = stops[stops.length - 1];
    if (last?.routeIndex === routeIndex) {
      last.bubbles.push(...bubbles);
      last.copies.push(...copies);
    } else if (bubbles.length > 0 || stop.facts) {
      stops.push({ routeIndex, bubbles, copies, ...(stop.facts ? { facts: stop.facts } : {}) });
    }
  }
  const bubbleAt = story.bubble ? drawnId(story.bubble.nodeId) : null;
  return {
    id: story.id,
    at: story.at,
    route,
    journey: story.journey,
    bubble: story.bubble && bubbleAt ? { ...story.bubble, nodeId: bubbleAt } : null,
    stops,
    facts: story.facts ? drawnFacts(story.facts, drawnIndex, route.length) : null,
    color: source.color,
    animate: source.animate,
    ...(story.reached ? { reached: drawnReached(story.reached, drawnIndex, route.length) } : {}),
  };
}
