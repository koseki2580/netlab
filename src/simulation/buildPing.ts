import { NetlabError } from '../errors';
import type { InFlightPacket } from '../types/packets';
import type { NetworkTopology } from '../types/topology';
import { isIpv6Address } from '../utils/ipv6';
import { isIpAddress } from '../utils/network';
import { AddressPlane } from './AddressPlane';
import { IcmpBuilder } from './pipeline/builders/IcmpBuilder';

/** Options of {@link buildPing}. */
export interface BuildPingOptions {
  /** The topology the packet is sent in; used to find the addresses. */
  topology: NetworkTopology;
  /** Id of the node that sends the ping. */
  from: string;
  /** IPv4 address to ping, e.g. `'203.0.113.10'`; not a node id. */
  to: string;
  /** Initial TTL. Default `64`. */
  ttl?: number;
}

/**
 * An IPv4 ICMP echo request (ping) ready for `sendPacket` from `useSimulation()`.
 *
 * The source address is the `from` node's `data.ip`, or its first interface's
 * address for a router. `dstNodeId` is the node that owns `to`, or `to` itself
 * when no node does. MAC addresses, ingress port and path are placeholders the
 * engine fills in as the packet travels (ARP included).
 *
 * @throws NetlabError `invariant/not-found` when `from` names no node;
 *   `invariant/no-ip` when it has no IPv4 address, or `to` is not an IPv4
 *   address (an IPv6 address, or a node id: the message names that node's
 *   address).
 *
 * @example
 * const { sendPacket } = useSimulation();
 * await sendPacket(buildPing({ topology, from: 'client-1', to: '203.0.113.10' }));
 */
export function buildPing({ topology, from, to, ttl = 64 }: BuildPingOptions): InFlightPacket {
  const addresses = new AddressPlane(topology);
  const source = addresses.findNode(from);
  if (!source) {
    throw new NetlabError({
      code: 'invariant/not-found',
      message: `buildPing: no node with id "${from}"`,
      context: { nodeId: from },
    });
  }
  const srcIp = addresses.primaryIp(source);
  if (!srcIp || isIpv6Address(srcIp) || isIpv6Address(to)) {
    throw new NetlabError({
      code: 'invariant/no-ip',
      message: isIpv6Address(to)
        ? `buildPing: ${to} is an IPv6 address; buildPing sends IPv4 only`
        : `buildPing: node "${from}" has no IPv4 address`,
      context: { nodeId: from, to },
    });
  }
  if (!isIpAddress(to) || to.split('.').some((octet) => Number(octet) > 255)) {
    const named = addresses.findNode(to);
    const address = named ? addresses.primaryIp(named) : undefined;
    throw new NetlabError({
      code: 'invariant/no-ip',
      message: named
        ? `buildPing: "${to}" is a node id; \`to\` takes an address${address ? `: use to: '${address}'` : ', and that node has none'}`
        : `buildPing: "${to}" is not an IPv4 address; \`to\` takes one such as '203.0.113.10'`,
      context: { nodeId: from, to },
    });
  }
  const destination = addresses.findOwner(to);
  return new IcmpBuilder().buildEchoRequest(from, destination?.id ?? to, srcIp, to, ttl);
}
