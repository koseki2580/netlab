/**
 * What two devices holding one address do to ARP (REQ-623, REQ-638): the
 * simulator's own run of the question "who has <address>?" on the network as
 * the learner set it. The grader refuses such an address without running the
 * simulator, so the card runs it for this one question: every holder answers,
 * and the asker keeps whichever answer came last (REQ-637).
 */
import type { NetlabNode, TopologySnapshot } from '../../../src/types/topology';
import { errorText, withEngine } from '../grade/engineRun';
import { prepare } from '../grade/prepare';
import type { CheckEvidence } from '../model/types';

export interface DuplicateArpExchange {
  readonly address: string;
  /** The device that asks "who has <address>?". */
  readonly asker: string;
  /** The devices that answer, in order, each with the MAC address it answers with. */
  readonly answers: readonly { readonly nodeId: string; readonly mac: string }[];
  /** The device whose answer came last: the asker keeps this one. */
  readonly kept: string;
}

const isHost = (node: NetlabNode) => node.data.role === 'client' || node.data.role === 'server';

/**
 * The exchange for a duplicate address the grader named, or null where it did
 * not name the two (a find-the-fault exercise, where that is the question) or
 * where nobody on this network would ask for it.
 */
export async function duplicateArpExchange(
  topology: TopologySnapshot,
  evidence: CheckEvidence,
): Promise<DuplicateArpExchange | null> {
  const { address, relatedNodeIds = [] } = evidence;
  if (evidence.diagnosis !== 'duplicate-address' || !address || relatedNodeIds.length < 2) {
    return null;
  }
  const roleOf = (id: string) => topology.nodes.find((node) => node.id === id)?.data.role;
  const routerAsks = !relatedNodeIds.some((id) => roleOf(id) === 'router');
  const network = (ip: string) => ip.split('.').slice(0, 3).join('.');
  const nearby = (node: NetlabNode) => network(node.data.ip ?? '') === network(address);
  // Neither holder is the router: a packet from another network makes the router
  // ask, on the way to them. One is: another host on that LAN asks, for its way out.
  const senders = topology.nodes
    .filter((node) => isHost(node) && node.data.ip && !relatedNodeIds.includes(node.id))
    .sort((a, b) => Number(nearby(a) === routerAsks) - Number(nearby(b) === routerAsks));
  try {
    const prepared = prepare(topology);
    for (const sender of senders) {
      const { hops } = await withEngine(prepared, (engine) => engine.ping(sender.id, address));
      const asker = hops.find(
        (hop) => hop.event === 'arp-request' && hop.arpFrame?.payload.targetIp === address,
      )?.nodeId;
      const answers = hops.flatMap((hop) =>
        hop.event === 'arp-reply' && hop.arpFrame?.payload.senderIp === address
          ? [{ nodeId: hop.nodeId, mac: hop.arpFrame.payload.senderMac }]
          : [],
      );
      const kept = answers[answers.length - 1];
      if (asker && kept && answers.length > 1) {
        return { address, asker, answers, kept: kept.nodeId };
      }
    }
  } catch (error) {
    // The card is extra: without it the result's own sentence still stands.
    console.warn('The ARP exchange for a duplicate address could not be run:', errorText(error));
  }
  return null;
}
