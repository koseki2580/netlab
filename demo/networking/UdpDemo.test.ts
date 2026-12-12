import { describe, expect, it } from 'vitest';
import type { PacketHop, PacketTrace } from '../../src/types/simulation';
import { simHarness } from './simHarness';
import { udpLessonActions } from './udpChallenges';
import { describeUdpSize, recordedPieces, UDP_TOPOLOGY, udpFragmentRows } from './UdpDemo';

describe('TC-LESSON-UDP-SIZE: the large UDP send is explained by size and pieces', () => {
  it('a 4000-byte payload is a 4028-byte IP packet, over the 1500-byte MTU, three fragments on a real link', () => {
    const size = describeUdpSize(4000);
    expect(size.udpBytes).toBe(4008);
    expect(size.ipBytes).toBe(4028);
    expect(size.overEthernetMtu).toBe(true);
    expect(size.realFragments).toEqual([1480, 1480, 1048]);
  });

  it('a small payload fits in one packet', () => {
    const size = describeUdpSize(5);
    expect(size.ipBytes).toBe(33);
    expect(size.overEthernetMtu).toBe(false);
    expect(size.realFragments).toEqual([]);
  });

  it('counts the pieces the recorded trace carried', () => {
    const hop = (step: number, extra: Partial<PacketHop> = {}) =>
      ({ step, event: 'forward', ...extra }) as PacketHop;
    const whole = { hops: [hop(0), hop(1)] } as PacketTrace;
    const split = {
      hops: [hop(0), hop(1, { fragmentIndex: 0, fragmentCount: 3 }), hop(2, { fragmentCount: 3 })],
    } as PacketTrace;
    expect(recordedPieces(whole)).toBe(1);
    expect(recordedPieces(split)).toBe(3);
  });
});

describe('TC-3476: the 4000-byte datagram cut for a 1500-byte link, as the Client would', () => {
  it('makes three fragments with offsets 0, 185, 370 and MF 1, 1, 0', () => {
    expect(udpFragmentRows(4000)).toEqual([
      { offsetUnits: 0, offsetBytes: 0, mf: true, totalLength: 1500, dataBytes: 1480 },
      { offsetUnits: 185, offsetBytes: 1480, mf: true, totalLength: 1500, dataBytes: 1480 },
      { offsetUnits: 370, offsetBytes: 2960, mf: false, totalLength: 1068, dataBytes: 1048 },
    ]);
  });

  it('a small datagram is not cut', () => {
    expect(udpFragmentRows(5)).toHaveLength(1);
  });

  it('the simulator carries all three pieces to the Server, under one identification', async () => {
    const harness = simHarness(UDP_TOPOLOGY);
    const sent = await udpLessonActions(
      harness.engine,
      harness.sendPacket,
      harness.topology,
    ).sendFragmented(7777, 'X'.repeat(4000));
    expect(sent).toHaveLength(3);
    const traces = harness.state().traces.filter((trace) => sent.includes(trace.packetId));
    expect(traces).toHaveLength(3);
    for (const trace of traces) {
      expect(trace.hops.some((hop) => hop.event === 'deliver' && hop.nodeId === 'server-1')).toBe(
        true,
      );
    }
  });
});
