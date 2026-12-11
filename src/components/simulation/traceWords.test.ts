import { describe, expect, it } from 'vitest';
import { createTranslator } from '../../i18n/createTranslator';
import { en } from '../../i18n/locales/en';
import { ja } from '../../i18n/locales/ja';
import type { PacketHop, PacketTrace } from '../../types/simulation';
import { traceOutcome, ttlBadge } from './traceWords';

const tEn = createTranslator('en', en);
const tJa = createTranslator('ja', ja);

function hop(
  step: number,
  event: PacketHop['event'],
  nodeId: string,
  ttl: number,
  extra: Partial<PacketHop> = {},
): PacketHop {
  return {
    step,
    nodeId,
    nodeLabel: nodeId,
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    ttl,
    protocol: 'ICMP',
    event,
    timestamp: step,
    ...extra,
  };
}

/** The multi-hop lesson's TTL 2 ping, as the engine records it. */
const TTL2: PacketTrace = {
  packetId: 'ttl2',
  srcNodeId: 'Client',
  dstNodeId: 'Server',
  status: 'dropped',
  hops: [
    hop(0, 'create', 'Client', 2),
    hop(1, 'arp-request', 'Client', 0),
    hop(2, 'arp-reply', 'R-1', 0),
    hop(3, 'forward', 'Client', 2),
    hop(4, 'arp-request', 'R-1', 0),
    hop(5, 'arp-reply', 'R-2', 0),
    hop(6, 'forward', 'R-1', 2),
    hop(7, 'drop', 'R-2', 1, { reason: 'ttl-exceeded', icmpGenerated: true }),
    hop(8, 'create', 'R-2', 64, { srcIp: '172.16.0.2' }),
    hop(9, 'forward', 'R-1', 64),
    hop(10, 'deliver', 'Client', 63),
  ],
};

describe('TC-3418: each hop of the packet carries its TTL (REQ-592)', () => {
  it('reads 2, 2→1, 1→0 ✗, then the error’s own TTLs; ARP hops carry none', () => {
    expect(TTL2.hops.map((_, index) => ttlBadge(TTL2, index))).toEqual([
      'TTL 2',
      null,
      null,
      'TTL 2',
      null,
      null,
      'TTL 2→1',
      'TTL 1→0 ✗',
      'TTL 64',
      'TTL 64→63',
      'TTL 63',
    ]);
  });
});

const ROUND_TRIP: PacketTrace = {
  packetId: 'ping',
  srcNodeId: 'client-1',
  dstNodeId: 'server-1',
  status: 'delivered',
  hops: [
    hop(0, 'create', 'client-1', 64, { nodeLabel: 'Client' }),
    hop(1, 'forward', 'router-1', 64, { nodeLabel: 'Router' }),
    hop(2, 'deliver', 'server-1', 63, { nodeLabel: 'Server' }),
    hop(3, 'create', 'server-1', 64, { nodeLabel: 'Server' }),
    hop(4, 'forward', 'router-1', 64, { nodeLabel: 'Router' }),
    hop(5, 'deliver', 'client-1', 63, { nodeLabel: 'Client' }),
  ],
};

describe('a delivered trace’s outcome (REQ-596)', () => {
  it('TC-3424: a round trip says it reached the destination and the reply came back', () => {
    expect(traceOutcome(ROUND_TRIP, tEn)).toBe('Reached Server; the reply came back to Client.');
    expect(traceOutcome(ROUND_TRIP, tJa)).toBe('Server に届き、返事が Client に戻りました。');
  });

  it('TC-3425: a one-way delivery says where it ended', () => {
    const oneWay = { ...ROUND_TRIP, hops: ROUND_TRIP.hops.slice(0, 3) };
    expect(traceOutcome(oneWay, tEn)).toBe('Delivered: it ended at Server.');
  });
});
