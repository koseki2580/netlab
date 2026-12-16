/**
 * TC-3640, TC-3641: the shape lessons' questions are answered by the trace of
 * the learner's own send, and the second send of Minimal has no ARP question.
 */
import { describe, expect, it } from 'vitest';
import { buildUdpPacket } from '../../src/layers/l4-transport/udpPacketBuilder';
import type { NetworkTopology } from '../../src/types/topology';
import { simHarness } from '../networking/simHarness';
import { MINIMAL_PREDICTION, STAR_PREDICTION, THREE_TIER_PREDICTION } from './basicLessons';
import { MINIMAL_DEMO_TOPOLOGY } from './MinimalDemo';
import { STAR_DEMO_TOPOLOGY } from './StarDemo';
import { THREE_TIER_DEMO_TOPOLOGY } from './ThreeTierDemo';

function lesson(topology: NetworkTopology, from: string) {
  const harness = simHarness(topology);
  const ip = (id: string) => harness.topology.nodes.find((node) => node.id === id)!.data.ip!;
  return {
    topology: harness.topology,
    send: async () => {
      harness.engine.reset();
      await harness.sendPacket(
        buildUdpPacket({
          srcNodeId: from,
          dstNodeId: 'server-1',
          srcIp: ip(from),
          dstIp: ip('server-1'),
          srcPort: 40000,
          dstPort: 7,
          payload: { layer: 'raw', data: 'hello' },
        }),
      );
      return harness.state().traces[harness.state().traces.length - 1]!;
    },
  };
}

describe('TC-3640: each shape lesson’s answer comes from the trace', () => {
  it('Minimal: the first send asks for the MAC address first; the second does not', async () => {
    const scene = lesson(MINIMAL_DEMO_TOPOLOGY, 'client-1');
    const first = await scene.send();
    expect(MINIMAL_PREDICTION.answer(first, scene.topology)).toBe('arp');
    expect(MINIMAL_PREDICTION.why(first, scene.topology)?.en).toContain('asked first (ARP)');
    const second = await scene.send();
    expect(MINIMAL_PREDICTION.answer(second, scene.topology)).toBe('packet');
    expect(MINIMAL_PREDICTION.why(second, scene.topology)?.ja).toContain('覚えていた');
  });

  it('Three-Tier: the frame is addressed to the Server, not to SW-1', async () => {
    const scene = lesson(THREE_TIER_DEMO_TOPOLOGY, 'client-1');
    const trace = await scene.send();
    expect(THREE_TIER_PREDICTION.answer(trace, scene.topology)).toBe('server');
    expect(THREE_TIER_PREDICTION.why(trace, scene.topology)?.en).toMatch(
      /reached Server still addressed to/,
    );
  });

  it('TC-3641: Star: only the Server gets the packet itself', async () => {
    const scene = lesson(STAR_DEMO_TOPOLOGY, 'client-1');
    const trace = await scene.send();
    expect(STAR_PREDICTION.answer(trace, scene.topology)).toBe('server');
    expect(STAR_PREDICTION.why(trace, scene.topology)?.ja).toContain(
      'Client-2、3、4 には届いていません',
    );
  });
});
