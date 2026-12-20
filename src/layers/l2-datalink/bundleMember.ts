import type { InFlightPacket } from '../../types/packets';
import type { Neighbor } from '../../types/simulation';
import type { NetlabEdge, NetworkTopology, SwitchPort } from '../../types/topology';
import { flowKeyFromPacket } from '../../utils/hashFlow';
import { PortChannel } from './PortChannel';

/** The port a link names at `nodeId`, if it names one. */
function handleAt(edge: NetlabEdge, nodeId: string): string | undefined {
  if (edge.source === nodeId) return edge.sourceHandle || undefined;
  if (edge.target === nodeId) return edge.targetHandle || undefined;
  return undefined;
}

/** The LACP channel a switch port at `nodeId`'s end of the link names. */
function channelAt(
  topology: NetworkTopology,
  edge: NetlabEdge,
  nodeId: string,
): string | undefined {
  const portId = handleAt(edge, nodeId);
  if (!portId) return undefined;
  const node = topology.nodes.find((candidate) => candidate.id === nodeId);
  const ports = (node?.data.ports ?? []) as SwitchPort[];
  return ports.find((port) => port.id === portId)?.lacp?.channelId;
}

interface Member {
  readonly channel: string;
  /** The member's port id: this end's port, else the far end's, else the link's id. */
  readonly portId: string;
}

function memberOf(topology: NetworkTopology, edge: NetlabEdge, nodeId: string): Member | null {
  const far = edge.source === nodeId ? edge.target : edge.source;
  const channel = channelAt(topology, edge, nodeId) ?? channelAt(topology, edge, far);
  if (!channel) return null;
  return { channel, portId: handleAt(edge, nodeId) ?? handleAt(edge, far) ?? edge.id };
}

/**
 * The link a frame of `packet` leaves `nodeId` by when the link it would take,
 * `edgeId`, is a member of an LACP channel (REQ-799): among the members of that
 * channel to the same next device in `up` (the links that may carry it), the
 * one `PortChannel.selectMember` picks for the frame's flow (IEEE 802.1AX frame
 * distribution). `edgeId` itself need not be up: a flow on a failed member
 * moves to the members left. Null when the link is in no channel or no member
 * of it is up, and the caller keeps its own choice.
 */
export function bundleMember(
  topology: NetworkTopology,
  nodeId: string,
  edgeId: string,
  up: readonly Neighbor[],
  packet: InFlightPacket,
): Neighbor | null {
  const edge = topology.edges.find((candidate) => candidate.id === edgeId);
  if (!edge) return null;
  const chosen = memberOf(topology, edge, nodeId);
  if (!chosen) return null;
  const nextNodeId = edge.source === nodeId ? edge.target : edge.source;
  const members = new Map<string, Neighbor>();
  for (const neighbor of up) {
    if (neighbor.nodeId !== nextNodeId) continue;
    const link = topology.edges.find((candidate) => candidate.id === neighbor.edgeId);
    const member = link ? memberOf(topology, link, nodeId) : null;
    if (member?.channel === chosen.channel && !members.has(member.portId)) {
      members.set(member.portId, neighbor);
    }
  }
  if (members.size === 0) return null;
  const channel = new PortChannel({ id: chosen.channel, activeMemberPortIds: [...members.keys()] });
  return members.get(channel.selectMember(flowKeyFromPacket(packet)).memberPortId) ?? null;
}

/**
 * The link a host sends `packet` on: its first link that is up, or, when that
 * link is a member of an LACP channel, the member the channel's hash picks.
 */
export function hostFirstLink(
  topology: NetworkTopology,
  nodeId: string,
  neighbors: readonly Neighbor[],
  packet: InFlightPacket,
): Neighbor | null {
  const first = neighbors[0];
  if (!first) return null;
  return bundleMember(topology, nodeId, first.edgeId, neighbors, packet) ?? first;
}
