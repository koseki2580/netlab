import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HookEngine } from '../../hooks/HookEngine';
import { SimulationContext } from '../../simulation/SimulationContext';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import type { InFlightPacket, IpPacket } from '../../types/packets';
import type { PacketHop, PacketTrace, SimulationState } from '../../types/simulation';
import type { NetworkTopology } from '../../types/topology';
import { NetlabContext } from '../NetlabContext';
import { I18nProvider } from '../../i18n/I18nProvider';
import { HopInspector } from './HopInspector';
import { preloadLazyDropWords } from './useLazyDropWords';

const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 0, y: 0 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 200, y: 0 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:01',
          },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 400, y: 0 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1' },
    { id: 'e2', source: 'router-1', target: 'server-1' },
  ],
  areas: [],
  routeTables: new Map(),
};

function renderHopInspector(
  selectedHop: PacketHop,
  locale = 'en',
  topology: NetworkTopology = TOPOLOGY,
  selectedPacket: InFlightPacket | null = null,
): string {
  const hookEngine = new HookEngine();
  const engine = new SimulationEngine(topology, hookEngine);
  const trace: PacketTrace = {
    packetId: 'pkt-hop-inspector',
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    hops: [selectedHop],
    status: 'in-flight',
  };
  const state: SimulationState = {
    status: 'paused',
    traces: [trace],
    currentTraceId: trace.packetId,
    currentStep: selectedHop.step,
    activeEdgeIds: [],
    activePathEdgeIds: [],
    highlightMode: 'path',
    traceColors: {},
    selectedHop,
    selectedPacket,
    nodeArpTables: {},
    natTables: [],
    connTrackTables: [],
  };

  return renderToStaticMarkup(
    <NetlabContext.Provider
      value={{
        topology,
        routeTable: topology.routeTables,
        areas: topology.areas,
        hookEngine,
      }}
    >
      <SimulationContext.Provider
        value={{
          engine,
          state,
          sendPacket: async () => {},
          simulateDhcp: async () => false,
          simulateDns: async () => null,
          getDhcpLeaseState: () => null,
          getDnsCache: () => null,
          exportPcap: () => new Uint8Array(),
          animationSpeed: 500,
          setAnimationSpeed: () => {},
          isRecomputing: false,
        }}
      >
        <I18nProvider locale={locale}>
          <HopInspector />
        </I18nProvider>
      </SimulationContext.Provider>
    </NetlabContext.Provider>,
  );
}

// TC-1479: the hop details of an ARP hop have no TTL; those of NDP give hop limit 255.
describe('HopInspector: ARP and NDP (TC-1479)', () => {
  const lookup = (extra: Partial<PacketHop>): PacketHop => ({
    step: 0,
    nodeId: 'client-1',
    nodeLabel: 'Client',
    srcIp: '10.0.0.10',
    dstIp: '10.0.0.1',
    ttl: 0,
    protocol: 'ARP',
    event: 'arp-request',
    timestamp: 0,
    ...extra,
  });

  it('ARP: sender and target, no TTL rows', () => {
    const html = renderHopInspector(
      lookup({
        arpFrame: {
          layer: 'L2',
          srcMac: '00:00:00:00:00:10',
          dstMac: 'ff:ff:ff:ff:ff:ff',
          etherType: 0x0806,
          payload: {
            layer: 'ARP',
            hardwareType: 1,
            protocolType: 0x0800,
            operation: 'request',
            senderMac: '00:00:00:00:00:10',
            senderIp: '10.0.0.10',
            targetMac: '00:00:00:00:00:00',
            targetIp: '10.0.0.1',
          },
        },
      }),
    );
    expect(html).toContain('Sender IP');
    expect(html).toContain('Target IP');
    expect(html).not.toContain('TTL In');
    expect(html).not.toContain('TTL Out');
  });

  // TC-1481 (REQ-355): in Japanese the field names are Japanese, the technical term beside them.
  it('TC-1481: names the ARP fields in Japanese', async () => {
    await preloadLazyDropWords();
    const html = renderHopInspector(
      lookup({
        arpFrame: {
          layer: 'L2',
          srcMac: '00:00:00:00:00:10',
          dstMac: 'ff:ff:ff:ff:ff:ff',
          etherType: 0x0806,
          payload: {
            layer: 'ARP',
            hardwareType: 1,
            protocolType: 0x0800,
            operation: 'request',
            senderMac: '00:00:00:00:00:10',
            senderIp: '10.0.0.10',
            targetMac: '00:00:00:00:00:00',
            targetIp: '10.0.0.1',
          },
        },
      }),
      'ja',
    );
    expect(html).toContain('問い合わせた機器の MAC');
    expect(html).toContain('中身の種類（EtherType）');
    expect(html).not.toContain('Sender MAC');
    expect(html).not.toContain('>EtherType<');
  });

  // TC-3065 (T4): an ARP reply's sender is the device that answered, its target the one that asked.
  it('TC-3065: names an ARP reply’s sender and target by the roles they play in a reply', async () => {
    await preloadLazyDropWords();
    const reply = lookup({
      nodeId: 'router-1',
      nodeLabel: 'R1',
      event: 'arp-reply',
      arpFrame: {
        layer: 'L2',
        srcMac: '00:00:00:01:00:00',
        dstMac: '00:00:00:00:00:10',
        etherType: 0x0806,
        payload: {
          layer: 'ARP',
          hardwareType: 1,
          protocolType: 0x0800,
          operation: 'reply',
          senderMac: '00:00:00:01:00:00',
          senderIp: '10.0.0.1',
          targetMac: '00:00:00:00:00:10',
          targetIp: '10.0.0.10',
        },
      },
    });
    const ja = renderHopInspector(reply, 'ja');
    expect(ja).toContain('答えた機器の MAC');
    expect(ja).toContain('答えた機器の IP');
    expect(ja).toContain('問い合わせた機器の MAC');
    expect(ja).toContain('問い合わせた機器の IP');
    expect(ja).not.toContain('探している');
    // The field names themselves stay the protocol's in English.
    const en = renderHopInspector(reply);
    expect(en).toContain('Sender MAC');
    expect(en).toContain('Target IP');
  });

  it('NDP: the IPv6 hop limit, 255, and no TTL rows', () => {
    const html = renderHopInspector(
      lookup({
        srcIp: '2001:db8::10',
        dstIp: 'ff02::1:ff00:1',
        protocol: 'ICMPv6',
        ttl: 255,
        event: 'ndp-solicit',
        ndpFrame: {
          layer: 'L2',
          srcMac: '00:00:00:00:00:10',
          dstMac: '33:33:ff:00:00:01',
          etherType: 0x86dd,
          payload: {
            layer: 'L3',
            version: 6,
            srcIp: '2001:db8::10',
            dstIp: 'ff02::1:ff00:1',
            ttl: 255,
            hopLimit: 255,
            nextHeader: 58,
            protocol: 58,
            payload: { layer: 'L4', type: 135, code: 0, checksum: 0, targetAddress: '2001:db8::1' },
          },
        } as unknown as NonNullable<PacketHop['ndpFrame']>,
      }),
    );
    expect(html).toContain('Hop Limit');
    expect(html).toContain('255');
    expect(html).not.toContain('TTL In');
  });
});

describe('HopInspector', () => {
  it('renders source and destination MAC rows when hop MACs are present', () => {
    const html = renderHopInspector({
      step: 1,
      nodeId: 'router-1',
      nodeLabel: 'R-1',
      srcIp: '10.0.0.10',
      dstIp: '203.0.113.10',
      srcMac: '00:00:00:01:00:01',
      dstMac: '02:00:00:00:00:20',
      ttl: 63,
      protocol: 'TCP',
      event: 'forward',
      fromNodeId: 'client-1',
      toNodeId: 'server-1',
      timestamp: 1,
    });

    expect(html).toContain('Src MAC');
    expect(html).toContain('Dst MAC');
    expect(html).toContain('00:00:00:01:00:01');
    expect(html).toContain('02:00:00:00:00:20');
  });

  it('renders em dashes for missing MAC values on legacy hops', () => {
    const html = renderHopInspector({
      step: 0,
      nodeId: 'client-1',
      nodeLabel: 'Client',
      srcIp: '10.0.0.10',
      dstIp: '203.0.113.10',
      ttl: 64,
      protocol: 'TCP',
      event: 'create',
      toNodeId: 'router-1',
      timestamp: 1,
    });
    const emDash = String.fromCharCode(8212);

    expect(html).toContain('Src MAC');
    expect(html).toContain('Dst MAC');
    expect(html).toContain(emDash);
  });

  it('renders fragmentation and reassembly annotations when hop metadata is present', () => {
    const html = renderHopInspector({
      step: 2,
      nodeId: 'router-1',
      nodeLabel: 'R-1',
      srcIp: '10.0.0.10',
      dstIp: '203.0.113.10',
      ttl: 63,
      protocol: 'ICMP',
      event: 'deliver',
      action: 'reassembly-complete',
      fragmentCount: 3,
      nextHopMtu: 600,
      timestamp: 2,
    });

    expect(html).toContain('Action');
    expect(html).toContain('Reassembly Complete');
    expect(html).toContain('Fragment');
    expect(html).toContain('3 total');
    expect(html).toContain('Next-hop MTU');
    expect(html).toContain('600');
  });

  it('perf: is wrapped in React.memo', () => {
    expect((HopInspector as unknown as { $$typeof: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );
  });
});

// TC-3211: in a network with VLANs a forwarded frame's 802.1Q tag is shown (REQ-491).
describe('HopInspector: the 802.1Q tag of a forwarded frame (TC-3211)', () => {
  const VLAN_TOPOLOGY: NetworkTopology = {
    ...TOPOLOGY,
    nodes: [
      ...TOPOLOGY.nodes,
      {
        id: 'switch-1',
        type: 'switch',
        position: { x: 100, y: 0 },
        data: {
          label: 'SW1',
          role: 'switch',
          layerId: 'l2',
          ports: [
            {
              id: 'p1',
              name: 'fa0/1',
              macAddress: '02:00:00:10:00:01',
              vlanMode: 'access',
              accessVlan: 10,
            },
            {
              id: 'p24',
              name: 'fa0/24',
              macAddress: '02:00:00:10:00:24',
              vlanMode: 'trunk',
              trunkAllowedVlans: [10],
            },
          ],
        },
      },
    ],
  };
  const forward = (extra: Partial<PacketHop> = {}): PacketHop => ({
    step: 0,
    nodeId: 'switch-1',
    nodeLabel: 'SW1',
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    ttl: 64,
    protocol: 'ICMP',
    event: 'forward',
    ingressInterfaceName: 'fa0/1',
    egressInterfaceName: 'fa0/24',
    timestamp: 0,
    ...extra,
  });
  const valueOf = (html: string, label: string) =>
    new RegExp(`>${label}</span><span[^>]*>([^<]*)<`).exec(html)?.[1] ?? null;

  it('reads "VLAN 10" for a frame that left tagged, "untagged" for one that did not', () => {
    expect(
      valueOf(renderHopInspector(forward({ vlanTag: 10 }), 'en', VLAN_TOPOLOGY), '802.1Q tag'),
    ).toBe('VLAN 10');
    expect(valueOf(renderHopInspector(forward(), 'en', VLAN_TOPOLOGY), '802.1Q tag')).toBe(
      'untagged',
    );
  });

  it('says it in Japanese', () => {
    expect(
      valueOf(renderHopInspector(forward({ vlanTag: 10 }), 'ja', VLAN_TOPOLOGY), '802.1Q タグ'),
    ).toBe('VLAN 10');
    expect(valueOf(renderHopInspector(forward(), 'ja', VLAN_TOPOLOGY), '802.1Q タグ')).toBe(
      'タグなし',
    );
  });

  it('shows no 802.1Q row in a network without VLANs', () => {
    expect(renderHopInspector(forward({ nodeId: 'router-1', nodeLabel: 'R-1' }))).not.toContain(
      '802.1Q',
    );
  });
});

// TC-3480, TC-3481: a fragment's own IPv4 header fields, read from the packet
// recorded at the hop (REQ-617, RFC 791 §3.1).
describe('HopInspector: the IPv4 fragment fields (TC-3480, TC-3481)', () => {
  const fragmentHop: PacketHop = {
    step: 11,
    nodeId: 'router-1',
    nodeLabel: 'R-1',
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    ttl: 63,
    protocol: 'ICMP',
    event: 'forward',
    toNodeId: 'server-1',
    action: 'fragment',
    fragmentIndex: 1,
    fragmentCount: 3,
    identification: 0x1a2b,
    nextHopMtu: 604,
    timestamp: 11,
  };
  const packetWith = (ip: Partial<IpPacket>): InFlightPacket => ({
    id: 'pkt',
    srcNodeId: 'client-1',
    dstNodeId: 'server-1',
    currentDeviceId: 'router-1',
    ingressPortId: 'eth0',
    path: [],
    timestamp: 11,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:01:00:01',
      dstMac: '00:00:00:02:00:00',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp: '10.0.0.10',
        dstIp: '203.0.113.10',
        ttl: 63,
        protocol: 1,
        payload: { layer: 'raw', data: '' },
        ...ip,
      } as IpPacket,
    },
  });

  it('TC-3480: shows Identification, Flags, Fragment Offset and Total Length of the fragment', () => {
    const html = renderHopInspector(
      fragmentHop,
      'en',
      TOPOLOGY,
      packetWith({
        identification: 0x1a2b,
        flags: { df: false, mf: true },
        fragmentOffset: 73,
        totalLength: 604,
      }),
    );

    expect(html).toContain('Identification');
    expect(html).toContain('0x1a2b (6699)');
    expect(html).toContain('MF=1 (more fragments follow), DF=0');
    expect(html).toContain('Fragment Offset');
    expect(html).toContain('73 (× 8 = byte 584)');
    expect(html).toContain('Total Length');
    expect(html).toContain('604 bytes (20 header + 584 data)');
  });

  it('TC-3480: the last fragment says so, and Japanese names the fields', () => {
    const html = renderHopInspector(
      { ...fragmentHop, fragmentIndex: 2 },
      'ja',
      TOPOLOGY,
      packetWith({
        identification: 0x1a2b,
        flags: { df: false, mf: false },
        fragmentOffset: 146,
        totalLength: 60,
      }),
    );

    expect(html).toContain('MF=0（最後の断片）、DF=0');
    expect(html).toContain('146（× 8 = 1168 バイト目から）');
    expect(html).toContain('60 バイト（ヘッダ 20 + データ 40）');
  });

  it('TC-3481: no fragment rows without a recorded packet, or for a packet that is not a fragment', () => {
    const withoutPacket = renderHopInspector(fragmentHop);
    const { action: _fragment, ...forwardHop } = fragmentHop;
    const whole = renderHopInspector(
      forwardHop,
      'en',
      TOPOLOGY,
      packetWith({ identification: 7, flags: { df: true, mf: false }, fragmentOffset: 0 }),
    );

    for (const html of [withoutPacket, whole]) {
      expect(html).not.toContain('Identification');
      expect(html).not.toContain('Fragment Offset');
      expect(html).not.toContain('Total Length');
    }
  });
});
