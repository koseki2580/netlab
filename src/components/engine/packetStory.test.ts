import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../cli/runtime';
import { HookEngine } from '../../hooks/HookEngine';
import { MainThreadEngine } from '../../simulation/worker/MainThreadEngine';
import type { PacketHop, PacketTrace } from '../../types/simulation';
import type { NetlabEdge, NetlabNode } from '../../types/topology';
import { bubbleForHop, canvasPacketFrom, packetStoryFrom } from './packetStory';

function hop(step: number, nodeId: string, extra: Partial<PacketHop> = {}): PacketHop {
  return {
    step,
    nodeId,
    nodeLabel: nodeId,
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    ttl: 64,
    protocol: 'ICMP',
    event: 'forward',
    timestamp: step,
    ...extra,
  };
}

const HOPS: PacketHop[] = [
  hop(0, 'client', { event: 'create', toNodeId: 'sw' }),
  hop(1, 'sw', { fromNodeId: 'client', toNodeId: 'router' }),
  hop(2, 'router', {
    event: 'arp-request',
    arpFrame: {
      layer: 'L2',
      srcMac: '00:00:00:02:00:01',
      dstMac: 'ff:ff:ff:ff:ff:ff',
      etherType: 0x0806,
      payload: {
        layer: 'ARP',
        hardwareType: 1,
        protocolType: 0x0800,
        operation: 'request',
        senderMac: '00:00:00:02:00:01',
        senderIp: '203.0.113.1',
        targetMac: '00:00:00:00:00:00',
        targetIp: '203.0.113.10',
      },
    },
  }),
  hop(3, 'server', {
    event: 'arp-reply',
    arpFrame: {
      layer: 'L2',
      srcMac: '02:e1:2e:d8:d4:08',
      dstMac: '00:00:00:02:00:01',
      etherType: 0x0806,
      payload: {
        layer: 'ARP',
        hardwareType: 1,
        protocolType: 0x0800,
        operation: 'reply',
        senderMac: '02:e1:2e:d8:d4:08',
        senderIp: '203.0.113.10',
        targetMac: '00:00:00:02:00:01',
        targetIp: '203.0.113.1',
      },
    },
  }),
  hop(4, 'router', { fromNodeId: 'sw', toNodeId: 'server' }),
  hop(5, 'server', { event: 'deliver', fromNodeId: 'router' }),
];

const TRACE: PacketTrace = {
  packetId: 'p1',
  srcNodeId: 'client',
  dstNodeId: 'server',
  hops: HOPS,
  status: 'delivered',
};

function state(overrides: Partial<Parameters<typeof packetStoryFrom>[0]> = {}) {
  return {
    traces: [TRACE],
    currentTraceId: 'p1',
    currentStep: -1,
    selectedHop: null,
    ...overrides,
  };
}

describe('packetStoryFrom', () => {
  it('draws nothing before a packet is sent', () => {
    expect(packetStoryFrom(state({ traces: [], currentTraceId: null }))).toBeNull();
  });

  it('rests the packet on the device of the hop being shown, arriving from where it came', () => {
    const story = packetStoryFrom(state({ currentStep: 1 }));
    expect(story).toMatchObject({ at: 'sw', route: ['client', 'sw'] });
  });

  it('shows the packet appearing at its source on the first hop', () => {
    expect(packetStoryFrom(state({ currentStep: 0 }))).toMatchObject({
      at: 'client',
      route: ['client'],
      bubble: null,
    });
  });

  it('follows a hop picked in the timeline over the step counter', () => {
    const story = packetStoryFrom(state({ currentStep: 1, selectedHop: HOPS[5]! }));
    expect(story?.at).toBe('server');
  });

  it('gives each hop its own identity so the motion replays per hop', () => {
    const first = packetStoryFrom(state({ currentStep: 1 }));
    const second = packetStoryFrom(state({ currentStep: 4 }));
    expect(first?.id).not.toBe(second?.id);
  });

  it('plays the whole journey when a packet was sent and not stepped, skipping the ARP side trip', () => {
    const story = packetStoryFrom(state());
    expect(story).toMatchObject({
      at: 'server',
      route: ['client', 'sw', 'router', 'server'],
      bubble: null,
    });
  });

  it('says where an unstepped packet was dropped', () => {
    const dropped: PacketTrace = {
      ...TRACE,
      hops: [HOPS[0]!, hop(1, 'router', { event: 'drop', reason: 'no-route' })],
      status: 'dropped',
    };
    const story = packetStoryFrom(state({ traces: [dropped] }));
    expect(story?.bubble).toMatchObject({
      kind: 'drop',
      nodeId: 'router',
      key: 'simulation.packetStory.dropNoRoute',
    });
  });

  it('points an unstepped journey at the address rewrite it went through', () => {
    const natted: PacketTrace = {
      ...TRACE,
      hops: [
        HOPS[0]!,
        hop(1, 'nat-router', {
          fromNodeId: 'client',
          natTranslation: {
            type: 'snat',
            preSrcIp: '192.168.1.10',
            preSrcPort: 54321,
            postSrcIp: '203.0.113.1',
            postSrcPort: 1024,
            preDstIp: '198.51.100.10',
            preDstPort: 80,
            postDstIp: '198.51.100.10',
            postDstPort: 80,
          },
        }),
        hop(2, 'server', { event: 'deliver', fromNodeId: 'nat-router' }),
      ],
    };
    const story = packetStoryFrom(state({ traces: [natted] }));
    expect(story?.at).toBe('server');
    expect(story?.bubble).toMatchObject({ kind: 'nat', nodeId: 'nat-router' });
  });
});

describe('bubbleForHop', () => {
  it('asks who owns the address on an ARP request', () => {
    expect(bubbleForHop(HOPS[2]!)).toEqual({
      kind: 'arpRequest',
      nodeId: 'router',
      key: 'simulation.packetStory.arpRequest',
      params: { ip: '203.0.113.10' },
    });
  });

  it('answers with the MAC address on an ARP reply', () => {
    expect(bubbleForHop(HOPS[3]!)).toEqual({
      kind: 'arpReply',
      nodeId: 'server',
      key: 'simulation.packetStory.arpReply',
      params: { mac: '02:e1:2e:d8:d4:08' },
    });
  });

  it('names the source rewrite of source NAT', () => {
    const bubble = bubbleForHop(
      hop(1, 'nat', {
        natTranslation: {
          type: 'snat',
          preSrcIp: '192.168.1.10',
          preSrcPort: 1,
          postSrcIp: '203.0.113.1',
          postSrcPort: 2,
          preDstIp: '198.51.100.10',
          preDstPort: 80,
          postDstIp: '198.51.100.10',
          postDstPort: 80,
        },
      }),
    );
    expect(bubble).toMatchObject({
      key: 'simulation.packetStory.natSource',
      params: { from: '192.168.1.10:1', to: '203.0.113.1:2' },
    });
  });

  it('names the destination rewrite of destination NAT', () => {
    const bubble = bubbleForHop(
      hop(1, 'nat', {
        natTranslation: {
          type: 'dnat',
          preSrcIp: '198.51.100.10',
          preSrcPort: 55000,
          postSrcIp: '198.51.100.10',
          postSrcPort: 55000,
          preDstIp: '203.0.113.1',
          preDstPort: 8080,
          postDstIp: '192.168.1.10',
          postDstPort: 80,
        },
      }),
    );
    expect(bubble).toMatchObject({
      key: 'simulation.packetStory.natDestination',
      params: { from: '203.0.113.1:8080', to: '192.168.1.10:80' },
    });
  });

  it('says a drop in words, falling back to a plain sentence for a reason it has no words for', () => {
    expect(bubbleForHop(hop(1, 'r', { event: 'drop', reason: 'ttl-exceeded' }))?.key).toBe(
      'simulation.packetStory.dropTtl',
    );
    expect(bubbleForHop(hop(1, 'r', { event: 'drop', reason: 'something-new' }))?.key).toBe(
      'simulation.packetStory.dropOther',
    );
  });

  // TC-835: the two drops the engine added in Phase 3a have their own words.
  it('TC-835: says an off-link next hop and a reserved address in words', () => {
    expect(bubbleForHop(hop(1, 'r', { event: 'drop', reason: 'next-hop-off-link' }))?.key).toBe(
      'simulation.packetStory.dropNextHopOffLink',
    );
    expect(bubbleForHop(hop(1, 'r', { event: 'drop', reason: 'reserved-address' }))?.key).toBe(
      'simulation.packetStory.dropReservedAddress',
    );
  });

  // TC-869: a frame no device took has its own words on the canvas.
  it('TC-869: says a frame copied to every port and taken by none in words', () => {
    expect(bubbleForHop(hop(1, 'sw', { event: 'drop', reason: 'no-receiver' }))?.key).toBe(
      'simulation.packetStory.dropNoReceiver',
    );
  });

  it('says nothing on a plain forward', () => {
    expect(bubbleForHop(HOPS[1]!)).toBeNull();
  });
});

describe('canvasPacketFrom', () => {
  const source = {
    state: state({ currentStep: 1 }),
    areas: [
      {
        id: 'lan',
        name: 'LAN',
        type: 'private' as const,
        subnet: '10.0.0.0/24',
        devices: ['client', 'sw'],
      },
    ],
    color: 'red',
    animate: true,
  };

  it('keeps the simulation name of the device while drawing on the devices on screen', () => {
    const packet = canvasPacketFrom(source, new Set(['client', 'sw', 'router', 'server']));
    expect(packet).toMatchObject({ at: 'sw', route: ['client', 'sw'], animate: true });
  });

  it('draws a device folded into a collapsed area as that area', () => {
    const packet = canvasPacketFrom(source, new Set(['__cluster__lan', 'router', 'server']));
    expect(packet).toMatchObject({ at: 'sw', route: ['__cluster__lan'] });
  });

  it('draws nothing when none of the devices is on screen', () => {
    expect(canvasPacketFrom(source, new Set(['router']))).toBeNull();
  });
});

/** An ARP frame as a hop carries it: who asks (sender) and for whom (target). */
function arp(
  operation: 'request' | 'reply',
  sender: { ip: string; mac: string },
  target: { ip: string; mac: string },
): NonNullable<PacketHop['arpFrame']> {
  return {
    layer: 'L2',
    srcMac: sender.mac,
    dstMac: operation === 'request' ? 'ff:ff:ff:ff:ff:ff' : target.mac,
    etherType: 0x0806,
    payload: {
      layer: 'ARP',
      hardwareType: 1,
      protocolType: 0x0800,
      operation,
      senderMac: sender.mac,
      senderIp: sender.ip,
      targetMac: operation === 'request' ? '00:00:00:00:00:00' : target.mac,
      targetIp: target.ip,
    },
  };
}

const CLIENT = { ip: '10.0.0.10', mac: '02:00:00:00:00:10' };
const ROUTER_IN = { ip: '10.0.0.1', mac: '00:00:00:01:00:00' };
const ROUTER_OUT = { ip: '203.0.113.1', mac: '00:00:00:01:00:01' };
const SERVER = { ip: '203.0.113.10', mac: '02:00:00:00:00:20' };

/** The ARP lesson's ping as the engine records it: two questions on the way out, none back. */
const ROUTED_PING: PacketTrace = {
  packetId: 'ping',
  srcNodeId: 'client',
  dstNodeId: 'server',
  status: 'delivered',
  hops: [
    hop(0, 'client', { event: 'create', toNodeId: 'router' }),
    hop(1, 'client', {
      event: 'arp-request',
      toNodeId: 'router',
      arpFrame: arp('request', CLIENT, ROUTER_IN),
    }),
    hop(2, 'router', {
      event: 'arp-reply',
      toNodeId: 'client',
      arpFrame: arp('reply', ROUTER_IN, CLIENT),
    }),
    hop(3, 'client', { toNodeId: 'router' }),
    hop(4, 'router', {
      event: 'arp-request',
      toNodeId: 'server',
      arpFrame: arp('request', ROUTER_OUT, SERVER),
    }),
    hop(5, 'server', {
      event: 'arp-reply',
      toNodeId: 'router',
      arpFrame: arp('reply', SERVER, ROUTER_OUT),
    }),
    hop(6, 'router', { fromNodeId: 'client', toNodeId: 'server' }),
    hop(7, 'server', { event: 'deliver', fromNodeId: 'router' }),
    hop(8, 'server', { event: 'create', toNodeId: 'router' }),
    hop(9, 'router', { fromNodeId: 'server', toNodeId: 'client' }),
    hop(10, 'client', { event: 'deliver', fromNodeId: 'router' }),
  ],
};

const PC_A = { ip: '10.0.0.11', mac: 'aa:00:00:00:00:01' };
const PC_B = { ip: '10.0.0.12', mac: 'aa:00:00:00:00:02' };

/** The course's step 3: the switch floods PC-A's question, and PC-C throws its copy away. */
const FLOODED: PacketTrace = {
  packetId: 'flood',
  srcNodeId: 'pc-a',
  dstNodeId: 'pc-b',
  status: 'delivered',
  hops: [
    hop(0, 'pc-a', { event: 'create', toNodeId: 'sw' }),
    hop(1, 'pc-a', {
      event: 'arp-request',
      toNodeId: 'pc-b',
      arpFrame: arp('request', PC_A, PC_B),
      flood: {
        copies: [
          {
            fromNodeId: 'sw',
            toNodeId: 'pc-c',
            edgeId: 'e3',
            egressPort: 'e3',
            outcome: 'discarded',
            reason: 'not-for-me',
          },
        ],
      },
    }),
    hop(2, 'pc-b', { event: 'arp-reply', toNodeId: 'pc-a', arpFrame: arp('reply', PC_B, PC_A) }),
    hop(3, 'pc-a', { toNodeId: 'sw' }),
    hop(4, 'sw', { fromNodeId: 'pc-a', toNodeId: 'pc-b' }),
    hop(5, 'pc-b', { event: 'deliver', fromNodeId: 'sw' }),
  ],
};

function journeyOf(trace: PacketTrace, showNeighborLookups: boolean) {
  return packetStoryFrom(
    { traces: [trace], currentTraceId: trace.packetId, currentStep: -1, selectedHop: null },
    { showNeighborLookups },
  );
}

describe('a journey that shows the neighbour lookups (REQ-454)', () => {
  it('TC-3142: goes to each asked device and back, waiting with the question and the answer', () => {
    const story = journeyOf(ROUTED_PING, true);
    expect(story?.route).toEqual([
      'client',
      'router',
      'client',
      'router',
      'server',
      'router',
      'server',
      'router',
      'client',
    ]);
    expect(story?.at).toBe('client');
    expect(
      story?.stops.map((stop) => ({
        at: story.route[stop.routeIndex],
        said: stop.bubbles.map((bubble) => [bubble.kind, bubble.nodeId, bubble.params]),
      })),
    ).toEqual([
      { at: 'client', said: [['arpRequest', 'client', { ip: '10.0.0.1' }]] },
      { at: 'router', said: [['arpReply', 'router', { mac: ROUTER_IN.mac }]] },
      { at: 'router', said: [['arpRequest', 'router', { ip: '203.0.113.10' }]] },
      { at: 'server', said: [['arpReply', 'server', { mac: SERVER.mac }]] },
    ]);
    expect(story?.stops.map((stop) => stop.routeIndex)).toEqual([0, 1, 3, 4]);
  });

  it('TC-3143: sends the flooded copy to the device that throws it away, while the question travels', () => {
    const story = journeyOf(FLOODED, true);
    expect(story?.route).toEqual(['pc-a', 'sw', 'pc-b', 'sw', 'pc-a', 'sw', 'pc-b']);
    const atAnswer = story?.stops.find((stop) => story.route[stop.routeIndex] === 'pc-b');
    expect(atAnswer?.routeIndex).toBe(2);
    expect(atAnswer?.copies).toEqual([{ from: 'sw', to: 'pc-c' }]);
    expect(atAnswer?.bubbles.map((bubble) => [bubble.kind, bubble.nodeId])).toEqual(
      expect.arrayContaining([
        ['arpReply', 'pc-b'],
        ['notForMe', 'pc-c'],
      ]),
    );
    expect(atAnswer?.bubbles.find((bubble) => bubble.kind === 'notForMe')?.key).toBe(
      'simulation.packetStory.notForMe',
    );
  });

  it('TC-3144: is the plain path without the option, and for a send that asked nothing', () => {
    const plain = journeyOf(ROUTED_PING, false);
    expect(plain?.route).toEqual(['client', 'router', 'server', 'router', 'client']);
    expect(plain?.stops).toEqual([]);
    const known: PacketTrace = {
      ...FLOODED,
      hops: FLOODED.hops.filter(
        (candidate) => candidate.event !== 'arp-request' && candidate.event !== 'arp-reply',
      ),
    };
    const story = journeyOf(known, true);
    expect(story?.route).toEqual(['pc-a', 'sw', 'pc-b']);
    expect(story?.stops).toEqual([]);
  });

  it('TC-3145: points each wait at the drawn route, its devices drawn as their area when folded', () => {
    const packet = canvasPacketFrom(
      {
        state: {
          traces: [FLOODED],
          currentTraceId: 'flood',
          currentStep: -1,
          selectedHop: null,
        },
        areas: [
          {
            id: 'left',
            name: 'Left',
            type: 'private' as const,
            subnet: '10.0.0.0/24',
            devices: ['pc-a', 'sw'],
          },
        ],
        color: 'red',
        animate: true,
        showNeighborLookups: true,
      },
      new Set(['__cluster__left', 'pc-b', 'pc-c']),
    );
    expect(packet?.route).toEqual(['__cluster__left', 'pc-b', '__cluster__left', 'pc-b']);
    expect(packet?.stops.map((stop) => packet.route[stop.routeIndex])).toEqual([
      '__cluster__left',
      'pc-b',
    ]);
    expect(packet?.stops[1]?.copies).toEqual([{ from: '__cluster__left', to: 'pc-c' }]);
    expect(packet?.stops[0]?.bubbles[0]?.nodeId).toBe('__cluster__left');
  });
});

/**
 * The ICMP lesson's TTL 2 ping as the engine records it: R2 drops it and its
 * Time Exceeded goes back to Host A, merged in after the drop.
 */
function icmpErrorTrace(drop: Partial<PacketHop>, reply: PacketHop[] | null = null): PacketTrace {
  return {
    packetId: 'ttl2',
    srcNodeId: 'host-a',
    dstNodeId: 'host-b',
    status: 'dropped',
    hops: [
      hop(0, 'host-a', { event: 'create', nodeLabel: 'Host A', toNodeId: 'router-r1' }),
      hop(1, 'router-r1', { nodeLabel: 'R1', fromNodeId: 'host-a', toNodeId: 'router-r2' }),
      hop(2, 'router-r2', {
        nodeLabel: 'R2',
        event: 'drop',
        fromNodeId: 'router-r1',
        icmpGenerated: true,
        ...drop,
      }),
      ...(reply ?? [
        hop(3, 'router-r2', {
          nodeLabel: 'R2',
          event: 'create',
          toNodeId: 'router-r1',
          srcIp: '10.0.1.2',
        }),
        hop(4, 'router-r1', { nodeLabel: 'R1', fromNodeId: 'router-r2', toNodeId: 'host-a' }),
        hop(5, 'host-a', { nodeLabel: 'Host A', event: 'deliver', fromNodeId: 'router-r1' }),
      ]),
    ],
  };
}

function said(story: ReturnType<typeof journeyOf>) {
  return story?.stops.map((stop) => ({
    at: story.route[stop.routeIndex],
    said: stop.bubbles.map((bubble) => [bubble.kind, bubble.nodeId, bubble.key]),
  }));
}

describe('a journey whose drop sent an ICMP error back (REQ-510)', () => {
  it('TC-3250: goes on from the drop with the Time Exceeded, back to the sender', () => {
    const story = journeyOf(icmpErrorTrace({ reason: 'ttl-exceeded' }), false);
    expect(story?.route).toEqual(['host-a', 'router-r1', 'router-r2', 'router-r1', 'host-a']);
    expect(story?.at).toBe('host-a');
    expect(said(story)).toEqual([
      { at: 'router-r2', said: [['drop', 'router-r2', 'simulation.packetStory.dropTtl']] },
    ]);
    expect(story?.bubble).toEqual({
      kind: 'icmpError',
      nodeId: 'host-a',
      key: 'simulation.packetStory.icmpBackTimeExceeded',
      params: { router: 'R2 (10.0.1.2)', host: 'Host A' },
    });
    // Told the same way on a canvas that shows the neighbour lookups.
    expect(journeyOf(icmpErrorTrace({ reason: 'ttl-exceeded' }), true)?.route).toEqual(
      story?.route,
    );
  });

  it('TC-3251: names Destination Unreachable and fragmentation needed, and ends at a drop of the message itself', () => {
    expect(journeyOf(icmpErrorTrace({ reason: 'no-route' }), false)?.bubble).toMatchObject({
      kind: 'icmpError',
      key: 'simulation.packetStory.icmpBackUnreachable',
      params: { router: 'R2 (10.0.1.2)', host: 'Host A' },
    });
    expect(
      journeyOf(icmpErrorTrace({ reason: 'fragmentation-needed', nextHopMtu: 1400 }), false)
        ?.bubble,
    ).toMatchObject({
      kind: 'icmpError',
      key: 'simulation.packetStory.icmpBackFragNeeded',
      params: { router: 'R2 (10.0.1.2)', host: 'Host A', mtu: '1400' },
    });
    const lost = journeyOf(
      icmpErrorTrace({ reason: 'ttl-exceeded' }, [
        hop(3, 'router-r2', { nodeLabel: 'R2', event: 'create', toNodeId: 'router-r1' }),
        hop(4, 'router-r1', { nodeLabel: 'R1', event: 'drop', reason: 'acl-deny' }),
      ]),
      false,
    );
    expect(lost?.route).toEqual(['host-a', 'router-r1', 'router-r2', 'router-r1']);
    expect(lost?.bubble).toMatchObject({
      kind: 'drop',
      nodeId: 'router-r1',
      key: 'simulation.packetStory.dropAcl',
    });
    expect(said(lost)).toEqual([
      { at: 'router-r2', said: [['drop', 'router-r2', 'simulation.packetStory.dropTtl']] },
    ]);
  });

  it('TC-3252: rests at a drop that no ICMP message follows, and shows a hop as before', () => {
    const silent = icmpErrorTrace({ reason: 'acl-deny', icmpGenerated: false });
    silent.hops = silent.hops.slice(0, 3);
    const story = journeyOf(silent, false);
    expect(story?.route).toEqual(['host-a', 'router-r1', 'router-r2']);
    expect(story?.stops).toEqual([]);
    expect(story?.bubble).toMatchObject({ kind: 'drop', nodeId: 'router-r2' });

    // Something recorded after the drop that is not the dropping device's own message.
    const other = icmpErrorTrace({ reason: 'ttl-exceeded' }, [
      hop(3, 'host-b', { event: 'create', toNodeId: 'router-r2' }),
      hop(4, 'router-r2', { event: 'deliver' }),
    ]);
    expect(journeyOf(other, false)?.route).toEqual(['host-a', 'router-r1', 'router-r2']);

    const shown = packetStoryFrom({
      traces: [icmpErrorTrace({ reason: 'ttl-exceeded' })],
      currentTraceId: 'ttl2',
      currentStep: 2,
      selectedHop: null,
    });
    expect(shown).toMatchObject({
      at: 'router-r2',
      route: ['router-r1', 'router-r2'],
      bubble: { kind: 'drop' },
      stops: [],
    });
  });
});

describe('an address rewrite is said for the field that changed (REQ-590)', () => {
  const translation = {
    preSrcIp: '198.51.100.10',
    preSrcPort: 80,
    postSrcIp: '198.51.100.10',
    postSrcPort: 80,
    preDstIp: '203.0.113.1',
    preDstPort: 1025,
    postDstIp: '192.168.1.20',
    postDstPort: 54322,
  };

  it('TC-3410: a reply source NAT puts back is told as its destination restored, with ports', () => {
    const bubble = bubbleForHop(
      hop(2, 'r-edge', { natTranslation: { type: 'snat', ...translation } }),
    );
    expect(bubble).toMatchObject({
      kind: 'nat',
      nodeId: 'r-edge',
      key: 'simulation.packetStory.natDestination',
      params: { from: '203.0.113.1:1025', to: '192.168.1.20:54322' },
    });
  });

  it('TC-3411: an outgoing rewrite names the sender; destination NAT names the destination; ports kept', () => {
    expect(
      bubbleForHop(
        hop(2, 'r-edge', {
          natTranslation: {
            type: 'snat',
            preSrcIp: '192.168.1.20',
            preSrcPort: 54322,
            postSrcIp: '203.0.113.1',
            postSrcPort: 1025,
            preDstIp: '198.51.100.10',
            preDstPort: 80,
            postDstIp: '198.51.100.10',
            postDstPort: 80,
          },
        }),
      ),
    ).toMatchObject({
      key: 'simulation.packetStory.natSource',
      params: { from: '192.168.1.20:54322', to: '203.0.113.1:1025' },
    });
    // A port-forward's reply: destination NAT that only changed the source back.
    expect(
      bubbleForHop(
        hop(2, 'r-edge', {
          natTranslation: {
            type: 'dnat',
            preSrcIp: '192.168.1.10',
            preSrcPort: 80,
            postSrcIp: '203.0.113.1',
            postSrcPort: 8080,
            preDstIp: '198.51.100.10',
            preDstPort: 55000,
            postDstIp: '198.51.100.10',
            postDstPort: 55000,
          },
        }),
      ),
    ).toMatchObject({
      key: 'simulation.packetStory.natSource',
      params: { from: '192.168.1.10:80', to: '203.0.113.1:8080' },
    });
  });

  it('TC-3410: the journey of that reply says the destination sentence', () => {
    const reply: PacketTrace = {
      packetId: 'reply',
      srcNodeId: 'host',
      dstNodeId: 'client-b',
      status: 'delivered',
      hops: [
        hop(0, 'host', { event: 'create', toNodeId: 'r-edge' }),
        hop(1, 'r-edge', {
          fromNodeId: 'host',
          toNodeId: 'client-b',
          natTranslation: { type: 'snat', ...translation },
        }),
        hop(2, 'client-b', { event: 'deliver', fromNodeId: 'r-edge' }),
      ],
    };
    expect(
      packetStoryFrom(state({ traces: [reply], currentTraceId: 'reply' }))?.bubble,
    ).toMatchObject({
      key: 'simulation.packetStory.natDestination',
      params: { from: '203.0.113.1:1025', to: '192.168.1.20:54322' },
    });
  });
});

describe('TC-3420: the ICMP error names the router with the address it came from (REQ-592)', () => {
  it('says "R-2 (172.16.0.2)"', () => {
    const trace = icmpErrorTrace({ reason: 'ttl-exceeded', nodeLabel: 'R-2' }, [
      hop(3, 'router-r2', {
        nodeLabel: 'R-2',
        event: 'create',
        toNodeId: 'router-r1',
        srcIp: '172.16.0.2',
      }),
      hop(4, 'host-a', { nodeLabel: 'Client', event: 'deliver', fromNodeId: 'router-r2' }),
    ]);
    expect(journeyOf(trace, false)?.bubble).toMatchObject({
      key: 'simulation.packetStory.icmpBackTimeExceeded',
      params: { router: 'R-2 (172.16.0.2)', host: 'Client' },
    });
  });
});

describe('how far the travelling packet has got (REQ-749)', () => {
  const areas = [
    {
      id: 'lan',
      name: 'LAN',
      type: 'private' as const,
      subnet: '10.0.0.0/24',
      devices: ['client', 'sw'],
    },
  ];

  it('TC-3770: each drawn device of a journey carries the furthest step reached there', () => {
    const source = { state: state(), areas, color: 'red', animate: true };
    const packet = canvasPacketFrom(source, new Set(['client', 'sw', 'router', 'server']));
    expect(packet?.route).toEqual(['client', 'sw', 'router', 'server']);
    // The ARP exchange (steps 2 and 3) happens at the router before it forwards (step 4).
    expect(packet?.reached).toEqual([0, 1, 4, 5]);
  });

  it('TC-3770: a collapsed area carries the steps of the devices folded into it', () => {
    const source = { state: state(), areas, color: 'red', animate: true };
    const packet = canvasPacketFrom(source, new Set(['__cluster__lan', 'router', 'server']));
    expect(packet?.route).toEqual(['__cluster__lan', 'router', 'server']);
    expect(packet?.reached).toEqual([1, 4, 5]);
  });

  it('TC-3770: one hop being shown says nothing of a journey', () => {
    const source = { state: state({ currentStep: 1 }), areas, color: 'red', animate: true };
    const packet = canvasPacketFrom(source, new Set(['client', 'sw', 'router', 'server']));
    expect(packet?.reached).toBeUndefined();
  });
});

/** One address on two hosts, the far one behind a second switch (REQ-637, REQ-783). */
describe('an ARP question two devices answer follows the links (REQ-783)', () => {
  const host = (id: string, ip: string, mac: string): NetlabNode => ({
    id,
    type: 'client',
    position: { x: 0, y: 0 },
    data: { label: id, role: 'client', layerId: 'l7', ip, mac },
  });
  const bridge = (id: string, ports: number): NetlabNode => ({
    id,
    type: 'switch',
    position: { x: 0, y: 0 },
    data: {
      label: id,
      role: 'switch',
      layerId: 'l2',
      ports: Array.from({ length: ports }, (_, index) => ({
        id: `p${index + 1}`,
        name: `fa0/${index + 1}`,
        macAddress: `02:00:00:99:0${id.length}:0${index + 1}`,
        vlanMode: 'access' as const,
        accessVlan: 1,
      })),
    },
  });
  const plug = (hostId: string, switchId: string, port: string): NetlabEdge => ({
    id: `e-${hostId}`,
    source: hostId,
    target: switchId,
    targetHandle: port,
  });
  const topology = enrichTopology({
    nodes: [
      host('asker', '10.0.0.10', '02:00:00:00:00:01'),
      host('far', '10.0.0.20', '02:00:00:00:00:21'),
      host('near', '10.0.0.20', '02:00:00:00:00:22'),
      bridge('sw', 3),
      bridge('sw22', 2),
    ],
    edges: [
      plug('asker', 'sw', 'p1'),
      plug('near', 'sw', 'p2'),
      plug('far', 'sw22', 'p1'),
      { id: 'e-trunk', source: 'sw', target: 'sw22', sourceHandle: 'p3', targetHandle: 'p2' },
    ],
    areas: [],
    routeTables: new Map(),
  });
  const ping = async () => {
    const engine = new MainThreadEngine(topology, new HookEngine());
    const trace = await engine.ping('asker', '10.0.0.20');
    engine.dispose();
    return trace;
  };
  const told = (trace: PacketTrace, withLinks: boolean) =>
    packetStoryFrom(
      { traces: [trace], currentTraceId: trace.packetId, currentStep: -1, selectedHop: null },
      { showNeighborLookups: true, ...(withLinks ? { topology } : {}) },
    );
  const linked = (a: string, b: string) =>
    topology.edges.some(
      (edge) =>
        (edge.source === a && edge.target === b) || (edge.source === b && edge.target === a),
    );

  it('TC-3845: every move is along a link, and both answers come back through the switches', async () => {
    const route = told(await ping(), true)?.route ?? [];
    const jumps = route.slice(1).flatMap((id, index) => {
      const from = route[index]!;
      return linked(from, id) ? [] : [`${from}->${id}`];
    });
    expect(jumps).toEqual([]);
    expect(route).toEqual([
      'asker',
      'sw',
      'near',
      'sw',
      'asker',
      'sw',
      'sw22',
      'far',
      'sw22',
      'sw',
      'asker',
      'sw',
      'sw22',
      'far',
      'sw22',
      'sw',
      'asker',
    ]);
  });

  it("TC-3846: told without the links, only the answer from off the packet's way is drawn straight", async () => {
    expect(told(await ping(), false)?.route).toEqual([
      'asker',
      'near',
      'asker',
      'sw',
      'sw22',
      'far',
      'sw22',
      'sw',
      'asker',
      'sw',
      'sw22',
      'far',
      'sw22',
      'sw',
      'asker',
    ]);
  });
});
