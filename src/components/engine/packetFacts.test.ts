import { describe, expect, it } from 'vitest';
import { MULTI_HOP_DEMO_TOPOLOGY } from '../../../demo/routing/MultiHopDemo';
import { simHarness } from '../../../demo/networking/simHarness';
import type { PacketHop, PacketTrace } from '../../types/simulation';
import type { CanvasPacket } from './canvasEngine';
import { factTag, factTrail } from './packetFacts';
import { canvasPacketFrom, type StoryState } from './packetStory';

/** The multi-hop lesson's ping, as the canvas draws it. */
async function pingStory(ttl: number, over: Partial<StoryState> = {}, showPacketFacts = true) {
  const { engine } = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
  await engine.ping('client-1', '203.0.113.10', { ttl }); // teaches the devices their neighbours
  const trace = await engine.ping('client-1', '203.0.113.10', { ttl });
  return { trace, packet: drawn(trace, over, { showPacketFacts }) };
}

function drawn(
  trace: PacketTrace,
  over: Partial<StoryState> = {},
  options: { showPacketFacts?: boolean; showNeighborLookups?: boolean } = { showPacketFacts: true },
): CanvasPacket {
  const ids = new Set(trace.hops.map((hop) => hop.nodeId));
  return canvasPacketFrom(
    {
      state: {
        traces: [trace],
        currentTraceId: trace.packetId,
        currentStep: -1,
        selectedHop: null,
        ...over,
      },
      areas: [],
      color: 'red',
      animate: true,
      ...options,
    },
    ids,
  )!;
}

/** What the tag reads on the way into each device, and while the packet is at it. */
const tags = (packet: CanvasPacket) =>
  packet.route.map((id, index) => [
    id,
    factTag(packet.facts!, index, 'arriving'),
    factTag(packet.facts!, index, 'at'),
  ]);

describe('the facts a packet carries on the diagram (REQ-707, REQ-708)', () => {
  it('TC-3675: a TTL 8 ping reads 8, then one less past each router, and the reply starts at 64', async () => {
    const { packet } = await pingStory(8);
    expect(tags(packet)).toEqual([
      ['client-1', 'TTL 8', 'TTL 8'],
      ['router-1', 'TTL 8', 'TTL 8→7'],
      ['router-2', 'TTL 7', 'TTL 7→6'],
      ['server-1', 'TTL 6', 'TTL 64'],
      ['router-2', 'TTL 64', 'TTL 64→63'],
      ['router-1', 'TTL 63', 'TTL 63→62'],
      ['client-1', 'TTL 62', 'TTL 62'],
    ]);
  });

  it('TC-3676: the packet waits at each router, which says the MAC addresses of the new frame', async () => {
    const { packet } = await pingStory(8);
    expect(packet.stops.map((stop) => packet.route[stop.routeIndex])).toEqual([
      'router-1',
      'router-2',
      'server-1',
      'router-2',
      'router-1',
    ]);
    expect(packet.stops[0]!.bubbles).toEqual([
      {
        kind: 'rewrite',
        nodeId: 'router-1',
        key: 'simulation.packetStory.newFrame',
        params: { src: '00:00:00:01:00:01', dst: '00:00:00:02:00:00' },
      },
    ]);
    expect(packet.stops[2]!.bubbles[0]).toMatchObject({
      nodeId: 'server-1',
      key: 'simulation.packetStory.newPacket',
      params: { ttl: 'TTL 64' },
    });
  });

  it('TC-3677: the router that takes the TTL to 0 says so, and its ICMP error leaves with a TTL of its own', async () => {
    const { packet } = await pingStory(2);
    expect(tags(packet)).toEqual([
      ['client-1', 'TTL 2', 'TTL 2'],
      ['router-1', 'TTL 2', 'TTL 2→1'],
      ['router-2', 'TTL 1', 'TTL 1→0 ✗'],
      ['router-1', 'TTL 64', 'TTL 64→63'],
      ['client-1', 'TTL 63', 'TTL 63'],
    ]);
    const atDrop = packet.stops.find((stop) => stop.routeIndex === 2)!;
    expect(atDrop.bubbles.map((bubble) => bubble.kind)).toEqual(['drop']);
  });

  it('TC-3678: once the packet rests, each router keeps what the sent packet lost there', async () => {
    expect(factTrail((await pingStory(8)).packet)).toEqual([
      { nodeId: 'router-1', text: 'TTL 8→7' },
      { nodeId: 'router-2', text: 'TTL 7→6' },
    ]);
    expect(factTrail((await pingStory(2)).packet)).toEqual([
      { nodeId: 'router-1', text: 'TTL 2→1' },
      { nodeId: 'router-2', text: 'TTL 1→0 ✗' },
    ]);
  });

  it('TC-3679: stepped to a router, the packet says the change there; an ARP hop carries no TTL', async () => {
    const { engine } = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
    const trace = await engine.ping('client-1', '203.0.113.10', { ttl: 8 });
    const at = (match: (hop: PacketHop) => boolean) =>
      drawn(trace, { currentStep: trace.hops.findIndex(match) });

    const router = at((hop) => hop.event === 'forward' && hop.nodeId === 'router-1');
    expect(router.route).toEqual(['client-1', 'router-1']);
    expect(tags(router)[1]).toEqual(['router-1', 'TTL 8', 'TTL 8→7']);
    expect(router.bubble).toMatchObject({ kind: 'rewrite', nodeId: 'router-1' });
    expect(router.stops).toEqual([]);
    expect(factTrail(router)).toEqual([]);

    const arp = at((hop) => hop.event === 'arp-request');
    expect(factTag(arp.facts!, 0, 'at')).toBeNull();
    expect(arp.bubble?.kind).toBe('arpRequest');
  });

  it('TC-3680: with the neighbour lookups played, the question and the answer carry no TTL', async () => {
    const { engine } = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
    const trace = await engine.ping('client-1', '203.0.113.10', { ttl: 8 });
    const packet = drawn(trace, {}, { showPacketFacts: true, showNeighborLookups: true });
    // Client asks R-1, sends; R-1 asks R-2, sends; R-2 asks the Server, sends.
    expect(tags(packet).slice(0, 7)).toEqual([
      ['client-1', 'TTL 8', 'TTL 8'],
      ['router-1', null, null],
      ['client-1', null, 'TTL 8'],
      ['router-1', 'TTL 8', 'TTL 8'],
      ['router-2', null, null],
      ['router-1', null, 'TTL 8→7'],
      ['router-2', 'TTL 7', 'TTL 7'],
    ]);
  });

  it('TC-3681: IPv6 names its field Hop Limit, and switches change nothing', () => {
    const base = {
      srcIp: '2001:db8:1::10',
      dstIp: '2001:db8:2::10',
      protocol: 'ICMPv6',
      timestamp: 0,
    };
    const hops = [
      { nodeId: 'a', event: 'create', ttl: 5, srcMac: 'm:a', dstMac: 'm:r1' },
      { nodeId: 'sw', event: 'forward', ttl: 5, srcMac: 'm:a', dstMac: 'm:r1' },
      { nodeId: 'r', event: 'forward', ttl: 5, srcMac: 'm:r2', dstMac: 'm:b' },
      { nodeId: 'b', event: 'deliver', ttl: 4, srcMac: 'm:r2', dstMac: 'm:b' },
    ].map((hop, step) => ({ ...base, ...hop, step, nodeLabel: hop.nodeId })) as PacketHop[];
    const packet = drawn({
      packetId: 'v6',
      srcNodeId: 'a',
      dstNodeId: 'b',
      status: 'delivered',
      hops,
    });
    expect(tags(packet).map(([id, , at]) => [id, at])).toEqual([
      ['a', 'Hop Limit 5'],
      ['sw', 'Hop Limit 5'],
      ['r', 'Hop Limit 5→4'],
      ['b', 'Hop Limit 4'],
    ]);
    expect(packet.stops.map((stop) => packet.route[stop.routeIndex])).toEqual(['r']);
  });

  it('TC-3682: without the prop the packet carries nothing and does not wait', async () => {
    const { packet } = await pingStory(8, {}, false);
    expect(packet.facts).toBeNull();
    expect(packet.stops).toEqual([]);
  });
});
