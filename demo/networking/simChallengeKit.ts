/**
 * The shared kit for challenges the simulation engine checks (REQ-449): a
 * lesson's goals are reached by what the engine did on the learner's sends —
 * its trace, its tables — not by a model of the controls.
 *
 * - page actions: the sends a lesson's buttons make, called the same way by the
 *   page and by its tests;
 * - a headless harness: the lesson's engine with a failure state, re-sending the
 *   last packet when a link is toggled, as `SimulationProvider autoRecompute` does;
 * - trace predicates: the facts a challenge reads from the engine's trace;
 * - `simChallenge`: a placeholder why until the facts reach the goal, then the
 *   why built from those facts (LessonChallenges keeps the why of the moment
 *   the goal was reached).
 */
import type { Bilingual, Challenge } from '../components/LessonChallenges';
import {
  compareBridgeId,
  DEFAULT_BRIDGE_PRIORITY,
  formatBridgeId,
  makeBridgeId,
} from '../../src/layers/l2-datalink/stp/BridgeId';
import { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { InFlightPacket } from '../../src/types/packets';
import {
  isNeighborLookupHop,
  packetEnd,
  type PacketHop,
  type PacketTrace,
  type SimulationState,
} from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

// ── Page actions ──────────────────────────────────────────────────────────────

/** The part of the engine a lesson's send buttons use. */
type SendingEngine = Pick<SimulationEngine, 'clear' | 'reset'>;

/** Start over, so every device asks again (`clear` empties the learned tables), then send. */
export async function sendFresh(
  engine: SendingEngine,
  send: () => Promise<unknown>,
): Promise<void> {
  engine.clear();
  await send();
}

/** Send again, keeping what each device learned (`reset` keeps the ARP tables). */
export async function sendKeeping(
  engine: SendingEngine,
  send: () => Promise<unknown>,
): Promise<void> {
  engine.reset();
  await send();
}

let packetSequence = 0;

/** An ICMP echo from one device to another, addressed with their IPs; null if either has none. */
export function packetBetween(
  topology: NetworkTopology,
  srcNodeId: string,
  dstNodeId: string,
  data = 'netlab',
): InFlightPacket | null {
  const srcIp = topology.nodes.find((node) => node.id === srcNodeId)?.data.ip;
  const dstIp = topology.nodes.find((node) => node.id === dstNodeId)?.data.ip;
  if (typeof srcIp !== 'string' || typeof dstIp !== 'string') return null;

  packetSequence += 1;
  return {
    id: `pkt-${Date.now()}-${packetSequence}`,
    srcNodeId,
    dstNodeId,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 1,
        payload: {
          layer: 'L4',
          type: 8,
          code: 0,
          checksum: 0,
          identifier: 1,
          sequenceNumber: 1,
          data,
        },
      },
    },
    currentDeviceId: srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

// ── Trace predicates ─────────────────────────────────────────────────────────

/**
 * The trace on screen: the one the engine has selected, the newest when several
 * share its id. The engine names a re-sent packet `pkt-<ms>`, so two sends in
 * one millisecond (a link cut right after a send) have the same id, and the
 * older is not the one on screen.
 */
export function currentTrace(state: SimulationState): PacketTrace | null {
  const id = state.currentTraceId;
  return [...state.traces].reverse().find((trace) => trace.packetId === id) ?? null;
}

/** A device's name in the lesson, or its id. */
export function labelOf(topology: NetworkTopology, nodeId: string): string {
  return topology.nodes.find((node) => node.id === nodeId)?.data.label ?? nodeId;
}

/** The IP an ARP question asked for. */
export function askedIp(hop: PacketHop): string | undefined {
  return hop.arpFrame?.payload.targetIp;
}

/** The ARP questions on a trace, optionally only those asked by one device or for one IP. */
export function arpAsks(
  trace: PacketTrace,
  filter: { readonly by?: string; readonly forIp?: string } = {},
): PacketHop[] {
  return trace.hops.filter(
    (hop) =>
      hop.event === 'arp-request' &&
      (filter.by === undefined || hop.nodeId === filter.by) &&
      (filter.forIp === undefined || askedIp(hop) === filter.forIp),
  );
}

/** The address a Neighbor Solicitation asked for (RFC 4861 §4.3). */
export function solicitedTarget(hop: PacketHop): string | undefined {
  return hop.ndpFrame?.payload.payload.targetAddress;
}

/**
 * The Neighbor Solicitations on a trace, optionally only those sent by one
 * device or for one address: the IPv6 sibling of `arpAsks`.
 */
export function ndpAsks(
  trace: PacketTrace,
  filter: { readonly by?: string; readonly forIp?: string } = {},
): PacketHop[] {
  return trace.hops.filter(
    (hop) =>
      hop.event === 'ndp-solicit' &&
      (filter.by === undefined || hop.nodeId === filter.by) &&
      (filter.forIp === undefined || solicitedTarget(hop) === filter.forIp),
  );
}

/** The hops at which a router forwarded the packet. */
export function routerHops(trace: PacketTrace, topology: NetworkTopology): PacketHop[] {
  return trace.hops.filter(
    (hop) =>
      hop.event === 'forward' &&
      topology.nodes.find((node) => node.id === hop.nodeId)?.data.role === 'router',
  );
}

/** How many times the packet was forwarded in or out of one of the named ports. */
export function portCrossings(trace: PacketTrace, portNames: Iterable<string>): number {
  const names = new Set(portNames);
  return trace.hops.filter(
    (hop) =>
      hop.event === 'forward' &&
      (names.has(hop.ingressInterfaceName ?? '') || names.has(hop.egressInterfaceName ?? '')),
  ).length;
}

/** The first hop at which a router gave up its best route for a fallback one. */
export function failoverHop(trace: PacketTrace): PacketHop | undefined {
  return trace.hops.find((hop) => hop.routingDecision?.winner?.selectedByFailover === true);
}

/** Whether the packet itself (not an ARP exchange beside it) ended this way, and for this reason. */
export function packetEndsWith(
  trace: PacketTrace,
  event: PacketHop['event'],
  reason?: string,
): boolean {
  const end = packetEnd(trace);
  return end?.event === event && (reason === undefined || end.reason === reason);
}

/** The devices the packet passed, in order, without the ARP exchanges beside its path. */
export function packetPath(trace: PacketTrace, topology: NetworkTopology): string[] {
  const nodes = trace.hops.filter((hop) => !isNeighborLookupHop(hop)).map((hop) => hop.nodeId);
  return nodes.filter((id, at) => id !== nodes[at - 1]).map((id) => labelOf(topology, id));
}

/** The VLAN of the access port a host is plugged into. */
export function accessVlanOf(topology: NetworkTopology, hostId: string): number | undefined {
  for (const edge of topology.edges) {
    const [switchId, portId] =
      edge.source === hostId
        ? [edge.target, edge.targetHandle]
        : edge.target === hostId
          ? [edge.source, edge.sourceHandle]
          : [undefined, undefined];
    if (!switchId) continue;
    const port = topology.nodes
      .find((node) => node.id === switchId)
      ?.data.ports?.find((candidate) => candidate.id === portId);
    if (port?.vlanMode === 'access') return port.accessVlan;
  }
  return undefined;
}

// ── Spanning tree ────────────────────────────────────────────────────────────
// Read from the spanning tree a topology carries (`stpStates`, `stpRoot`), as
// the page's `NetlabProvider` adds it; without one there is no root and no port.

/** The switch that is root bridge, with its bridge ID as the switches show it. */
export function rootBridgeOf(topology: NetworkTopology): { label: string; id: string } | null {
  const root = topology.stpRoot;
  if (!root) return null;
  const node = topology.nodes.find((candidate) => {
    const ports = candidate.data.ports ?? [];
    if (candidate.data.role !== 'switch' || ports.length === 0) return false;
    const id = makeBridgeId(candidate.data.stpConfig?.priority ?? DEFAULT_BRIDGE_PRIORITY, ports);
    return compareBridgeId(id, root) === 0;
  });
  return node ? { label: node.data.label, id: formatBridgeId(root) } : null;
}

/** A switch port as "Switch C fa0/2 (→ Switch B)": its switch, its name, the device at its far end. */
export function portLabel(topology: NetworkTopology, switchNodeId: string, portId: string): string {
  const node = topology.nodes.find((candidate) => candidate.id === switchNodeId);
  const name = node?.data.ports?.find((candidate) => candidate.id === portId)?.name;
  const edge = topology.edges.find(
    (candidate) =>
      (candidate.source === switchNodeId && candidate.sourceHandle === portId) ||
      (candidate.target === switchNodeId && candidate.targetHandle === portId),
  );
  const far = edge ? (edge.source === switchNodeId ? edge.target : edge.source) : '';
  return `${labelOf(topology, switchNodeId)} ${name ?? portId} (→ ${labelOf(topology, far)})`;
}

/** The ports spanning tree blocks, as "Switch C fa0/2 (→ Switch B)". */
export function blockedPortsOf(topology: NetworkTopology): string[] {
  return [...(topology.stpStates?.values() ?? [])]
    .filter((port) => port.role === 'BLOCKED')
    .map((port) => portLabel(topology, port.switchNodeId, port.portId));
}

/** Whether any port is disabled: a link shut down rather than blocked by spanning tree. */
export function anyLinkDown(topology: NetworkTopology): boolean {
  return [...(topology.stpStates?.values() ?? [])].some((port) => port.role === 'DISABLED');
}

// ── Challenge ────────────────────────────────────────────────────────────────

export interface SimChallengeSpec<Facts> {
  readonly id: string;
  readonly goal: Bilingual;
  readonly hint: Bilingual;
  /** The why shown until the goal is reached: the mechanism, without numbers. */
  readonly placeholder: Bilingual;
  /** What the engine did that reaches the goal; null or undefined while it is not reached. */
  readonly facts: Facts | null | undefined;
  /** The why, built from the engine's facts. */
  readonly why: (facts: Facts) => Bilingual;
}

/** A challenge reached exactly when the engine's facts are there, explained by them. */
export function simChallenge<Facts>(spec: SimChallengeSpec<Facts>): Challenge {
  const { id, goal, hint, facts } = spec;
  if (facts === null || facts === undefined) {
    return { id, goal, hint, reached: false, why: spec.placeholder };
  }
  return { id, goal, hint, reached: true, why: spec.why(facts) };
}
