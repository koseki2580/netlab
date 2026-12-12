/**
 * What two devices holding one address do to ARP (REQ-623), read from the
 * network as the learner set it. The grader refuses such an address without
 * running the simulator, and the simulator lets only one holder answer; on a
 * real LAN both answer the question "who has <address>?", and the asker keeps
 * whichever answer came last.
 */
import { deriveDeterministicMac } from '../../../src/utils/network';
import { isInSubnet } from '../../../src/utils/cidr';
import type { NetlabNode, TopologySnapshot } from '../../../src/types/topology';
import type { CheckEvidence } from '../model/types';

export interface DuplicateArpExchange {
  readonly address: string;
  /** The device that asks "who has <address>?". */
  readonly asker: string;
  /** The devices that answer, each with the MAC address it answers with. */
  readonly answers: readonly { readonly nodeId: string; readonly mac: string }[];
}

const isHost = (node: NetlabNode) => node.data.role === 'client' || node.data.role === 'server';

/** The MAC a device answers for `address` with: a host's own, a router's interface's. */
function macFor(node: NetlabNode, address: string): string {
  if (node.data.role === 'router') {
    const side = node.data.interfaces?.find((entry) => entry.ipAddress === address);
    if (side?.macAddress) return side.macAddress;
  }
  return node.data.mac ?? deriveDeterministicMac(node.id);
}

/**
 * The exchange for a duplicate address the grader named, or null where it did
 * not name the two (a find-the-fault exercise, where that is the question).
 */
export function duplicateArpExchange(
  topology: Pick<TopologySnapshot, 'nodes'>,
  evidence: CheckEvidence,
): DuplicateArpExchange | null {
  const { address, relatedNodeIds = [] } = evidence;
  if (evidence.diagnosis !== 'duplicate-address' || !address || relatedNodeIds.length < 2) {
    return null;
  }
  const holders = relatedNodeIds.flatMap((id) => {
    const node = topology.nodes.find((entry) => entry.id === id);
    return node ? [node] : [];
  });
  if (holders.length < 2) return null;
  // The LAN the address is on: the router side whose network holds it.
  const gateway = topology.nodes.find(
    (node) =>
      node.data.role === 'router' &&
      (node.data.interfaces ?? []).some(
        (side) => side.ipAddress && isInSubnet(address, `${side.ipAddress}/${side.prefixLength}`),
      ),
  );
  if (!gateway) return null;
  const side = (gateway.data.interfaces ?? []).find((entry) =>
    isInSubnet(address, `${entry.ipAddress}/${entry.prefixLength}`),
  )!;
  // Neither holder is the router: the router asks, on the way to them. One is:
  // another host on that LAN asks, for its way out.
  const asker = holders.some((node) => node.id === gateway.id)
    ? topology.nodes.find(
        (node) =>
          isHost(node) &&
          !relatedNodeIds.includes(node.id) &&
          node.data.ip !== undefined &&
          isInSubnet(node.data.ip, `${side.ipAddress}/${side.prefixLength}`),
      )?.id
    : gateway.id;
  if (!asker) return null;
  return {
    address,
    asker,
    answers: holders.map((node) => ({ nodeId: node.id, mac: macFor(node, address) })),
  };
}
