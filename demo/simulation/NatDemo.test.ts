import { describe, expect, it } from 'vitest';
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketHop, PacketTrace } from '../../src/types/simulation';
import { simHarness } from '../networking/simHarness';
import { isNatLessonRow } from './NatDemo';
import { NAT_DEMO_TOPOLOGY } from './natDemoTopology';

describe('the rows the NAT lesson lists', () => {
  /** TC-628 — the router's ARP lookup repeats on every send and is the ARP lesson's subject. */
  it('leaves the ARP question and answer out, and keeps every other row', () => {
    const hop = (event: PacketHop['event']) => ({ step: 0, event }) as PacketHop;
    expect(isNatLessonRow(hop('arp-request'))).toBe(false);
    expect(isNatLessonRow(hop('arp-reply'))).toBe(false);
    for (const event of ['create', 'forward', 'deliver', 'drop'] as const) {
      expect(isNatLessonRow(hop(event)), event).toBe(true);
    }
  });

  it('never hides a whole send', () => {
    expect(isNatLessonRow({ packetId: 'p', hops: [] } as unknown as PacketTrace)).toBe(true);
  });
});

/**
 * TC-3745 — private addresses work only inside: the ISP router has no route
 * to 192.168.1.0/24, so a packet from the Internet Host to a private address
 * stops at R-ISP instead of reaching the home network.
 */
describe('TC-3745: a packet from outside to a private address never gets past the ISP router', () => {
  it('is dropped at R-ISP with no route, and R-ISP holds no route to 192.168.1.0/24', async () => {
    const isp = NAT_DEMO_TOPOLOGY.nodes.find((n) => n.id === 'isp-router')!;
    expect(isp.data.staticRoutes?.map((r) => r.destination)).not.toContain('192.168.1.0/24');

    const harness = simHarness(NAT_DEMO_TOPOLOGY);
    await harness.sendPacket({
      id: 'tc-3745',
      srcNodeId: 'server-1',
      dstNodeId: 'client-1',
      currentDeviceId: 'server-1',
      ingressPortId: '',
      path: [],
      timestamp: 0,
      frame: {
        layer: 'L2',
        srcMac: '00:00:00:00:00:01',
        dstMac: '00:00:00:00:00:02',
        etherType: 0x0800,
        payload: {
          layer: 'L3',
          srcIp: '198.51.100.10',
          dstIp: '192.168.1.10',
          ttl: 64,
          protocol: 6,
          payload: {
            layer: 'L4',
            srcPort: 55000,
            dstPort: 80,
            seq: 0,
            ack: 0,
            flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
            payload: { layer: 'raw', data: '' },
          },
        },
      },
    } as InFlightPacket);
    const traces = harness.state().traces;
    const trace = traces[traces.length - 1]!;
    expect(trace.status).toBe('dropped');
    const drop = trace.hops.find((h) => h.event === 'drop')!;
    expect(drop.nodeId).toBe('isp-router');
    expect(drop.reason).toBe('no-route');
    expect(trace.hops.some((h) => h.nodeId === 'nat-router')).toBe(false);
  });
});
