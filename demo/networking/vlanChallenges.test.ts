/**
 * TC-2799: the VLAN lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did with the learner's last send under the trunk's state:
 * delivered or dropped, the path, and why. The engine runs headless here.
 */
import { describe, expect, it } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { makeEngine } from '../../src/simulation/__fixtures__/helpers';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../src/types/failure';
import type { InFlightPacket } from '../../src/types/packets';
import { vlanChallenges, vlanObservation } from './vlanChallenges';
import { VLAN_DEMO_TOPOLOGY } from './VlanDemo';

const TRUNK = 'e-trunk';

function ping(src: string, dst: string): InFlightPacket {
  const ip = (id: string) =>
    VLAN_DEMO_TOPOLOGY.nodes.find((node) => node.id === id)!.data.ip as string;
  return {
    id: `p-${src}-${dst}-${Math.random()}`,
    srcNodeId: src,
    dstNodeId: dst,
    currentDeviceId: src,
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
        srcIp: ip(src),
        dstIp: ip(dst),
        ttl: 64,
        protocol: 1,
        payload: { layer: 'L4', type: 8, code: 0, checksum: 0, identifier: 1, sequenceNumber: 1 },
      },
    },
  };
}

/** The lesson: its two send buttons and the trunk button, on one engine. */
function lesson() {
  const topology = enrichTopology(VLAN_DEMO_TOPOLOGY);
  const engine = makeEngine(topology);
  let failure: FailureState = EMPTY_FAILURE_STATE;
  const trunkDown = () => failure.downEdgeIds.has(TRUNK);
  const challenges = () =>
    vlanChallenges(vlanObservation(engine.getState(), topology, trunkDown()));
  return {
    challenges,
    byId: (id: string) => challenges().find((c) => c.id === id)!,
    send: async (src: string, dst: string) => {
      engine.reset();
      await engine.send(ping(src, dst), failure);
    },
    /** Break or restore the trunk; the lesson then sends the last packet again. */
    toggleTrunk: async () => {
      failure = {
        ...EMPTY_FAILURE_STATE,
        downEdgeIds: trunkDown() ? new Set() : new Set([TRUNK]),
      };
      await engine.resend(failure);
    },
  };
}

describe('TC-2799: the VLAN challenges are reached only by what the engine did with the last send', () => {
  it('none is reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['cross-vlan', false],
      ['stays-local', false],
      ['no-answer', false],
    ]);
  });

  it('cross-vlan: A1 → B1 with the trunk up is delivered by R1; A1 → A2, or with the trunk cut, is not', async () => {
    const scene = lesson();
    await scene.send('host-a1', 'host-a2');
    expect(scene.byId('cross-vlan').reached).toBe(false);
    await scene.send('host-a1', 'host-b1');
    const reached = scene.byId('cross-vlan');
    expect(reached.reached).toBe(true);
    // From the trace: the gateway asked for, R1's two sub-interfaces, the trunk crossed twice.
    expect(reached.why.en).toContain('10.0.10.1');
    expect(reached.why.en).toContain('eth0.10');
    expect(reached.why.en).toContain('eth0.20');
    expect(reached.why.en).toContain('fa0/24 2 times');
    expect(reached.why.ja).toContain('2 回');
    await scene.toggleTrunk();
    expect(scene.byId('cross-vlan').reached).toBe(false);
  });

  it('stays-local: with the trunk cut A1 → A2 is still delivered; with it up it does not count', async () => {
    const scene = lesson();
    await scene.send('host-a1', 'host-a2');
    expect(scene.byId('stays-local').reached).toBe(false);
    await scene.toggleTrunk();
    const reached = scene.byId('stays-local');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('A1 → SW1 → A2');
    expect(reached.why.en).toContain('fa0/1');
    expect(reached.why.en).toContain('fa0/2');
  });

  it('no-answer: with the trunk cut A1 → B1 dies on an unanswered ARP; A1 → A2 does not', async () => {
    const scene = lesson();
    await scene.toggleTrunk();
    await scene.send('host-a1', 'host-a2');
    expect(scene.byId('no-answer').reached).toBe(false);
    await scene.send('host-a1', 'host-b1');
    const reached = scene.byId('no-answer');
    expect(reached.reached).toBe(true);
    // A1 asked for its router, not B1's address; only A2 heard it.
    expect(reached.why.en).toContain('10.0.10.1');
    expect(reached.why.en).toContain('10.0.20.21');
    expect(reached.why.en).toContain('A2');
    expect(reached.why.ja).toContain('10.0.10.1');
  });
});
