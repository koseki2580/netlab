/**
 * The spanning-tree lesson's BPDU exchange (REQ-610): an illustration of what
 * the switches would send to reach the tree the simulator computed. The
 * simulator works the tree out directly (`computeStp`) and sends no BPDUs;
 * these are read back from its result: who is root, each switch's cost to
 * it, and which ports are designated or blocked.
 */
import {
  compareBridgeId,
  DEFAULT_BRIDGE_PRIORITY,
  formatBridgeId,
  makeBridgeId,
} from '../../src/layers/l2-datalink/stp/BridgeId';
import type { BridgeId } from '../../src/types/topology';
import { computeStp } from '../../src/layers/l2-datalink/stp/computeStp';
import type { NetworkTopology } from '../../src/types/topology';

/** The bridge priorities 802.1D-2004 allows: 0 to 61440 in steps of 4096 (REQ-609). */
export const STP_PRIORITIES: readonly number[] = Array.from({ length: 16 }, (_, i) => i * 4096);

/** One BPDU, as the lesson lists it: who sends it to whom, and its three fields. */
export interface Bpdu {
  /** Sent while the switch still believes it is root itself. */
  readonly claim: boolean;
  readonly from: string;
  readonly to: readonly string[];
  readonly rootId: string;
  /** Root path cost: the sender's own cost to the root. */
  readonly cost: number;
  readonly sender: string;
}

/** A port spanning tree blocks, with the better BPDU it hears on its link. */
export interface BlockedPort {
  /** The switch whose port blocks. */
  readonly at: string;
  /** The switch at the far end of the port's link. */
  readonly toward: string;
  readonly beatenBy: Bpdu;
  /** What the blocked switch would have offered on that link. */
  readonly ownCost: number;
  readonly ownSender: string;
}

export interface BpduExchange {
  readonly bpdus: readonly Bpdu[];
  readonly root: string | null;
  readonly blocked: readonly BlockedPort[];
}

interface SwitchInfo {
  readonly id: string;
  readonly label: string;
  readonly bridgeId: BridgeId;
}

interface Link {
  readonly a: string;
  readonly aPort: string;
  readonly b: string;
  readonly bPort: string;
}

/** The BPDUs that elect the tree the simulator computed for `topology`, in the order they are sent. */
export function bpduExchange(topology: NetworkTopology): BpduExchange {
  const stp = computeStp(topology);
  const switches: SwitchInfo[] = topology.nodes
    .filter((node) => node.data.role === 'switch' && (node.data.ports ?? []).length > 0)
    .map((node) => ({
      id: node.id,
      label: node.data.label,
      bridgeId: makeBridgeId(
        node.data.stpConfig?.priority ?? DEFAULT_BRIDGE_PRIORITY,
        node.data.ports ?? [],
      ),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
  const byId = new Map(switches.map((info) => [info.id, info]));
  const roleAt = (nodeId: string, portId: string) => stp.ports.get(`${nodeId}:${portId}`)?.role;

  // Links between two switches that are not down (no shut port at either end).
  const links: Link[] = topology.edges.flatMap((edge) =>
    byId.has(edge.source) &&
    byId.has(edge.target) &&
    edge.sourceHandle &&
    edge.targetHandle &&
    roleAt(edge.source, edge.sourceHandle) !== 'DISABLED' &&
    roleAt(edge.target, edge.targetHandle) !== 'DISABLED'
      ? [{ a: edge.source, aPort: edge.sourceHandle, b: edge.target, bPort: edge.targetHandle }]
      : [],
  );
  const ends = (id: string) =>
    links.flatMap((link) =>
      link.a === id
        ? [{ port: link.aPort, far: link.b }]
        : link.b === id
          ? [{ port: link.bPort, far: link.a }]
          : [],
    );
  const labels = (ids: string[]) =>
    ids.map((id) => byId.get(id)?.label ?? id).sort((left, right) => left.localeCompare(right));

  const rootInfo = stp.root
    ? (switches.find((info) => compareBridgeId(info.bridgeId, stp.root!) === 0) ?? null)
    : null;
  /** A switch's cost to the root: the same on each of its ports that is not shut. */
  const costOf = (id: string) => {
    const port = ends(id)[0]?.port;
    const cost = port ? stp.ports.get(`${id}:${port}`)?.rootPathCost : undefined;
    return id === rootInfo?.id ? 0 : (cost ?? Number.POSITIVE_INFINITY);
  };

  const bpdus: Bpdu[] = [];
  // First, every switch believes it is root and says so to its neighbours.
  for (const info of switches) {
    const to = ends(info.id).map((end) => end.far);
    if (to.length === 0) continue;
    const own = formatBridgeId(info.bridgeId);
    bpdus.push({
      claim: true,
      from: info.label,
      to: labels(to),
      rootId: own,
      cost: 0,
      sender: own,
    });
  }
  if (!rootInfo) return { bpdus, root: null, blocked: [] };

  // Then the root's BPDU, and each switch's on its designated ports, nearest the root first.
  const rootId = formatBridgeId(rootInfo.bridgeId);
  const sent = new Map<string, Bpdu>();
  const order = switches
    .filter((info) => Number.isFinite(costOf(info.id)))
    .sort(
      (left, right) =>
        costOf(left.id) - costOf(right.id) || compareBridgeId(left.bridgeId, right.bridgeId),
    );
  for (const info of order) {
    const to = ends(info.id)
      .filter((end) => roleAt(info.id, end.port) === 'DESIGNATED')
      .map((end) => end.far);
    if (to.length === 0) continue;
    const bpdu: Bpdu = {
      claim: false,
      from: info.label,
      to: labels(to),
      rootId,
      cost: costOf(info.id),
      sender: formatBridgeId(info.bridgeId),
    };
    bpdus.push(bpdu);
    sent.set(info.id, bpdu);
  }

  const blocked: BlockedPort[] = switches.flatMap((info) =>
    ends(info.id).flatMap((end) => {
      const beatenBy = sent.get(end.far);
      if (roleAt(info.id, end.port) !== 'BLOCKED' || !beatenBy) return [];
      return [
        {
          at: info.label,
          toward: byId.get(end.far)?.label ?? end.far,
          beatenBy,
          ownCost: costOf(info.id),
          ownSender: formatBridgeId(info.bridgeId),
        },
      ];
    }),
  );
  return { bpdus, root: rootInfo.label, blocked };
}
