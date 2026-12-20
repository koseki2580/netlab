import { NetlabError } from '../errors';
import type { HookEngine } from '../hooks/HookEngine';
import { EMPTY_FAILURE_STATE, type FailureState } from '../types/failure';
import type { IgmpMessage, InFlightPacket, IpPacket } from '../types/packets';
import type { RouteEntry } from '../types/routing';
import type { Neighbor, PacketHop } from '../types/simulation';
import type { NetlabNode, NetworkTopology } from '../types/topology';
import { ArpBuilder, FrameMaterializer, IcmpBuilder } from './pipeline/builders';
import { ArpDispatcher, ForwardingLoop } from './pipeline/dispatch';
import { InterfaceResolver, MacResolver, PortResolver } from './pipeline/resolvers';
import type { AddressPlane } from './AddressPlane';
import { ServiceOrchestrator } from './ServiceOrchestrator';
import { LinkQueueRegistry } from './LinkQueueRegistry';
import { TraceRecorder } from './TraceRecorder';
import { FlowCollector } from '../observability/FlowCollector';
import { NetflowExporter } from '../observability/NetflowExporter';
import { SflowSampler } from '../observability/SflowSampler';
import type { ArpCacheMode, PrecomputeOptions, PrecomputeResult } from './types';
import { canonicalizeIpv6, isIpv6Address } from '../utils/ipv6';

export { deriveDeterministicMac } from '../utils/network';

export function isIgmpMessage(payload: IpPacket['payload']): payload is IgmpMessage {
  return 'igmpType' in payload && 'groupAddress' in payload;
}

export function isUdpDatagram(
  payload: IpPacket['payload'],
): payload is import('../types/packets').UdpDatagram {
  return (
    payload.layer === 'L4' &&
    'srcPort' in payload &&
    'dstPort' in payload &&
    !('flags' in payload) &&
    !('type' in payload)
  );
}

export class ForwardingPipeline {
  private readonly ifaceResolver: InterfaceResolver;
  private readonly macResolver: MacResolver;
  private readonly icmpBuilder: IcmpBuilder;
  private readonly forwardingLoop: ForwardingLoop;
  /** Every node's addresses, leases included; forwarders see the same plane. */
  readonly addresses: AddressPlane;
  /**
   * Each router's NetFlow cache. It outlives a single trace: a flow's packets
   * and bytes add up send after send, as they do on a real exporter, until the
   * traces are cleared.
   */
  private readonly netflowExporters = new Map<string, NetflowExporter>();
  /**
   * Each switch's sFlow sampler. Like the NetFlow cache it outlives a single
   * trace, so 1 in N counts the packets the switch forwards send after send
   * (RFC 3176), until the traces are cleared.
   */
  private readonly sflowSamplers = new Map<string, SflowSampler>();
  /**
   * What devices have learned by ARP, address to MAC, kept for the life of this
   * engine under `arpCache: 'persist'`. Null under `'per-send'`, where every
   * send starts with nothing learned.
   */
  private readonly learnedArp: Map<string, string> | null;
  /**
   * What each switch has learned (MAC with VLAN to port), by switch id, kept
   * exactly as long as `learnedArp`.
   */
  private readonly learnedMacs: Map<string, Map<string, string>> | null;

  constructor(
    private readonly topology: NetworkTopology,
    _hookEngine: HookEngine,
    private readonly traceRecorder: TraceRecorder,
    private readonly services: ServiceOrchestrator,
    options: { readonly arpCache?: ArpCacheMode } = {},
  ) {
    const persist = (options.arpCache ?? 'persist') === 'persist';
    this.learnedArp = persist ? new Map() : null;
    this.learnedMacs = persist ? new Map() : null;
    this.addresses = services.addresses;
    this.ifaceResolver = new InterfaceResolver(topology);
    const portResolver = new PortResolver(topology);
    this.macResolver = new MacResolver(this.ifaceResolver, this.addresses);
    this.icmpBuilder = new IcmpBuilder();
    const arpBuilder = new ArpBuilder();
    const frameMaterializer = new FrameMaterializer();
    const arpDispatcher = new ArpDispatcher(
      this.traceRecorder,
      this.ifaceResolver,
      this.macResolver,
      portResolver,
      arpBuilder,
      frameMaterializer,
      this.addresses,
    );
    this.forwardingLoop = new ForwardingLoop(
      topology,
      this.traceRecorder,
      this.services,
      this.ifaceResolver,
      this.macResolver,
      portResolver,
      this.icmpBuilder,
      frameMaterializer,
      arpDispatcher,
      this.addresses,
      (nodeId, excludeNodeId, failureState) =>
        this.getNeighbors(nodeId, excludeNodeId, failureState),
    );
  }

  // ── Topology helpers ───────────────────────────────────────────────────────

  getNeighbors(
    nodeId: string,
    excludeNodeId: string | null = null,
    failureState: FailureState = EMPTY_FAILURE_STATE,
  ): Neighbor[] {
    return this.ifaceResolver.getNeighbors(nodeId, excludeNodeId, failureState);
  }

  findNode(nodeId: string) {
    return this.ifaceResolver.findNode(nodeId);
  }

  getEffectiveNodeIp(node: NetlabNode | null): string | undefined {
    return this.addresses.nodeIp(node);
  }

  getRouteTable(nodeId: string): readonly RouteEntry[] {
    return this.topology.routeTables.get(nodeId) ?? [];
  }

  getEffectiveNodeIpv6(node: NetlabNode | null): string | undefined {
    if (!node) return undefined;
    if (typeof node.data.ipv6 === 'string' && node.data.ipv6.trim()) {
      return canonicalizeIpv6(node.data.ipv6);
    }
    const iface = (node.data.interfaces ?? []).find((candidate) => candidate.ipv6Address);
    return iface?.ipv6Address ? canonicalizeIpv6(iface.ipv6Address) : undefined;
  }

  withPacketIps(packet: InFlightPacket, ips: { srcIp?: string; dstIp?: string }): InFlightPacket {
    const srcIp = ips.srcIp ?? packet.frame.payload.srcIp;
    const dstIp = ips.dstIp ?? packet.frame.payload.dstIp;
    if (srcIp === packet.frame.payload.srcIp && dstIp === packet.frame.payload.dstIp) {
      return packet;
    }
    return {
      ...packet,
      frame: {
        ...packet.frame,
        payload: {
          ...packet.frame.payload,
          srcIp,
          dstIp,
        },
      },
    };
  }

  /** Forget what devices have learned by ARP, as when the traces are cleared. */
  clearArpCache(): void {
    this.learnedArp?.clear();
    this.learnedMacs?.clear();
  }

  /**
   * The cache a send works with. Per send, a new one. Persisted, the engine's
   * own, after dropping any entry whose address no longer belongs to a device
   * with the MAC it records (two may hold one address); a probe gets a copy, so it learns nothing for later.
   */
  private arpCacheForSend(
    options: PrecomputeOptions,
    failureState: FailureState,
  ): Map<string, string> {
    const learned = this.learnedArp;
    if (!learned) return new Map();
    // Who holds a VRRP virtual address depends on what is off in this send (RFC 9568).
    const addresses = this.addresses.under(failureState);
    for (const [key, mac] of learned) {
      const ip = key.slice(key.lastIndexOf(' ') + 1);
      const held = this.topology.nodes.some(
        (node) => addresses.ownsIp(node, ip) && this.macsOf(node).includes(mac),
      );
      if (!held) learned.delete(key);
    }
    return options.probe ? new Map(learned) : learned;
  }

  private macsOf(node: NetlabNode): string[] {
    return [
      this.addresses.endpointMac(node),
      ...(typeof node.data.mac === 'string' ? [node.data.mac] : []),
      ...(node.data.interfaces ?? []).map((iface) => iface.macAddress),
    ];
  }

  /** Empty every router's NetFlow cache and restart every switch's sFlow count, as when the traces are cleared. */
  clearFlowCaches(): void {
    this.netflowExporters.clear();
    this.sflowSamplers.clear();
  }

  // ── Core precomputation ────────────────────────────────────────────────────

  private async precomputeDetailed(
    packet: InFlightPacket,
    failureState: FailureState = EMPTY_FAILURE_STATE,
    options: PrecomputeOptions = {},
  ): Promise<PrecomputeResult> {
    const hops: PacketHop[] = [];
    const snapshots: InFlightPacket[] = [];
    const nodeArpTables: Record<string, Record<string, string>> = {};
    const arpCache = this.arpCacheForSend(options, failureState);
    // A probe works on a copy of what the switches know, so it leaves nothing learned.
    const macTables = !this.learnedMacs
      ? new Map<string, Map<string, string>>()
      : options.probe
        ? new Map([...this.learnedMacs].map(([id, table]) => [id, new Map(table)]))
        : this.learnedMacs;
    const reassemblers = new Map<string, import('./Reassembler').Reassembler>();
    const linkQueues = new LinkQueueRegistry();
    const flowCollector = new FlowCollector();
    const netflowExporters = options.probe
      ? new Map<string, NetflowExporter>()
      : this.netflowExporters;
    const sflowSamplers = options.probe ? new Map<string, SflowSampler>() : this.sflowSamplers;
    const baseTs = Date.now();
    const current = packet.srcNodeId;
    const workingPacket = this.forwardingLoop.materializePacket(
      { ...packet, currentDeviceId: current },
      failureState,
      arpCache,
    );

    const { generatedIcmpPackets } = await this.forwardingLoop.run(
      {
        packet: workingPacket,
        current,
        ingressFrom: null,
        ingressEdgeId: null,
        senderIp: null,
        stepCounter: 0,
        baseTs,
        visitedStates: new Set<string>(),
      },
      {
        hops,
        snapshots,
        nodeArpTables,
        arpCache,
        macTables,
        reassemblers,
        linkQueues,
        flowCollector,
        netflowExporters,
        sflowSamplers,
        failureState,
        options,
      },
    );

    const lastHop = hops[hops.length - 1];
    const status = lastHop?.event === 'deliver' ? 'delivered' : 'dropped';

    let result: PrecomputeResult = {
      trace: {
        packetId: packet.id,
        label: this.traceRecorder.deriveTraceLabel(packet),
        srcNodeId: packet.srcNodeId,
        dstNodeId: packet.dstNodeId,
        hops,
        status,
        ...(packet.sessionId !== undefined ? { sessionId: packet.sessionId } : {}),
      },
      nodeArpTables,
      snapshots,
    };

    for (const generatedIcmpPacket of generatedIcmpPackets) {
      const generatedResult = await this.precomputeDetailed(generatedIcmpPacket, failureState, {
        suppressGeneratedIcmp: true,
        ...(options.probe ? { probe: true } : {}),
      });
      result = this.traceRecorder.mergeResults(result, generatedResult, {
        preservePrimaryStatus: true,
      });
    }

    this.traceRecorder.setSnapshots(packet.id, result.snapshots);
    return result;
  }

  async precompute(
    packet: InFlightPacket,
    failureState: FailureState = EMPTY_FAILURE_STATE,
    options: PrecomputeOptions = {},
  ): Promise<PrecomputeResult> {
    return this.precomputeDetailed(packet, failureState, options);
  }

  /** The host with `ip` that took the echo request: with two of them, not always the first (REQ-637). */
  private echoedBy(trace: PrecomputeResult['trace'], ip: string): string | undefined {
    return trace.hops.find((hop) => {
      const node = hop.event === 'deliver' ? this.findNode(hop.nodeId) : null;
      return node !== null && this.addresses.ownsIp(node, ip);
    })?.nodeId;
  }

  async ping(
    srcNodeId: string,
    dstIp: string,
    options?: { ttl?: number },
  ): Promise<PrecomputeResult> {
    if (isIpv6Address(dstIp)) {
      return this.ping6(srcNodeId, dstIp, options);
    }

    const srcNode = this.findNode(srcNodeId);
    if (!srcNode) {
      throw new NetlabError({
        code: 'invariant/not-found',
        message: `Node ${srcNodeId} not found`,
        context: { nodeId: srcNodeId },
      });
    }

    const srcIp = this.getEffectiveNodeIp(srcNode);
    if (!srcIp) {
      throw new NetlabError({
        code: 'invariant/no-ip',
        message: `Node ${srcNodeId} has no effective IP`,
        context: { nodeId: srcNodeId },
      });
    }

    const dstNode = this.addresses.findOwner(dstIp);
    const requestPacket = this.icmpBuilder.buildEchoRequest(
      srcNodeId,
      dstNode?.id ?? dstIp,
      srcIp,
      dstIp,
      options?.ttl ?? 64,
    );

    let result = await this.precomputeDetailed(requestPacket, EMPTY_FAILURE_STATE);

    if (result.trace.status === 'delivered' && dstNode) {
      const replyPacket = this.icmpBuilder.buildEchoReply(
        this.echoedBy(result.trace, dstIp) ?? dstNode.id,
        srcNodeId,
        dstIp,
        srcIp,
        requestPacket,
      );
      const replyResult = await this.precomputeDetailed(replyPacket, EMPTY_FAILURE_STATE);
      result = this.traceRecorder.mergeResults(result, replyResult);
      this.traceRecorder.setSnapshots(result.trace.packetId, result.snapshots);
    }

    return result;
  }

  async ping6(
    srcNodeId: string,
    dstIp: string,
    options?: { ttl?: number },
  ): Promise<PrecomputeResult> {
    const srcNode = this.findNode(srcNodeId);
    if (!srcNode) {
      throw new NetlabError({
        code: 'invariant/not-found',
        message: `Node ${srcNodeId} not found`,
        context: { nodeId: srcNodeId },
      });
    }

    const srcIp = this.getEffectiveNodeIpv6(srcNode);
    if (!srcIp) {
      throw new NetlabError({
        code: 'invariant/no-ip',
        message: `Node ${srcNodeId} has no effective IPv6 address`,
        context: { nodeId: srcNodeId },
      });
    }

    const canonicalDst = canonicalizeIpv6(dstIp);
    const dstNode = this.addresses.findOwner(canonicalDst);
    const requestPacket = this.icmpBuilder.buildIpv6EchoRequest(
      srcNodeId,
      dstNode?.id ?? canonicalDst,
      srcIp,
      canonicalDst,
      options?.ttl ?? 64,
    );

    let result = await this.precomputeDetailed(requestPacket, EMPTY_FAILURE_STATE);

    if (result.trace.status === 'delivered' && dstNode) {
      const replyPacket = this.icmpBuilder.buildIpv6EchoReply(
        dstNode.id,
        srcNodeId,
        canonicalDst,
        srcIp,
        requestPacket,
      );
      const replyResult = await this.precomputeDetailed(replyPacket, EMPTY_FAILURE_STATE);
      result = this.traceRecorder.mergeResults(result, replyResult);
      this.traceRecorder.setSnapshots(result.trace.packetId, result.snapshots);
    }

    return result;
  }

  async traceroute(srcNodeId: string, dstIp: string, maxHops = 30): Promise<PrecomputeResult[]> {
    const traces: PrecomputeResult[] = [];
    const dstNode = this.addresses.findOwner(dstIp);

    for (let ttl = 1; ttl <= maxHops; ttl++) {
      const traceResult = await this.ping(srcNodeId, dstIp, { ttl });
      traces.push(traceResult);

      if (dstNode && this.echoedBy(traceResult.trace, dstIp) !== undefined) {
        break;
      }
      // A router that reports the destination unreachable ends it, as `!N` and `!H` do.
      if (
        traceResult.trace.hops.some(
          (hop) =>
            (hop.reason === 'no-route' || hop.reason === 'arp-no-reply') && hop.icmpGenerated,
        )
      ) {
        break;
      }
    }

    return traces;
  }
}
