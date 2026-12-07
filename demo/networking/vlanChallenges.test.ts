/**
 * TC-2799: the VLAN lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did with the learner's last send under the trunk's state:
 * delivered or dropped, the path, and why. The engine runs headless here.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from './simHarness';
import { vlanChallenges, vlanLessonActions, vlanObservation } from './vlanChallenges';
import { VLAN_DEMO_TOPOLOGY } from './VlanDemo';

const TRUNK = 'e-trunk';

/** The lesson: its two send buttons and the trunk button, on one engine — the page's own actions. */
function lesson() {
  const harness = simHarness(VLAN_DEMO_TOPOLOGY);
  // The failure state the learner last sent under, as the page keeps it (REQ-492).
  let sentUnder: unknown = null;
  const challenges = () =>
    vlanChallenges(
      vlanObservation(
        harness.state(),
        harness.topology,
        harness.isEdgeDown(TRUNK),
        sentUnder === harness.failure(),
      ),
    );
  const { sendBetween } = vlanLessonActions(harness.engine, harness.topology, harness.sendPacket);
  return {
    challenges,
    byId: (id: string) => challenges().find((c) => c.id === id)!,
    state: harness.state,
    send: (src: string, dst: string) => {
      sentUnder = harness.failure();
      return sendBetween(src, dst);
    },
    /** Break or restore the trunk; the lesson then sends the last packet again. */
    toggleTrunk: () => harness.toggleEdge(TRUNK),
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
    // REQ-492 (amended): the re-send after the cut is not the learner's send.
    expect(scene.byId('stays-local').reached).toBe(false);
    await scene.send('host-a1', 'host-a2');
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

describe('TC-3030: stays-local is not credited from a routed trace sent before the trunk was cut (X2)', () => {
  it('A1 → B1 with the trunk up, then cutting the trunk, never reaches stays-local', async () => {
    const scene = lesson();
    await scene.send('host-a1', 'host-b1');
    // The page renders the cut before its re-send finishes: the routed trace is still on screen.
    const recompute = scene.toggleTrunk();
    expect(scene.byId('stays-local').reached).toBe(false);
    await recompute;
    expect(scene.byId('stays-local').reached).toBe(false);
  });
});

describe('TC-3039: the cross-vlan goal asks for two trunk crossings, and its why names the tag each way', () => {
  it('A1 → B1 crosses the trunk twice; the why names the VLAN tag towards R1 and from R1', async () => {
    const scene = lesson();
    expect(scene.byId('cross-vlan').goal.en).toBe(
      'Get a packet delivered that crosses the trunk twice on its way.',
    );
    await scene.send('host-a1', 'host-b1');
    const why = scene.byId('cross-vlan').why;
    expect(why.ja).toContain('R1 へ向かうときは VLAN 10 の札、R1 から出るときは VLAN 20 の札');
    expect(why.en).toContain('up to R1 tagged VLAN 10, back down from R1 tagged VLAN 20');
  });
});

describe('TC-3213: a goal counts only after a send the learner made with the trunk as it is (REQ-492)', () => {
  it('no-answer: breaking the trunk after A1 → B1 re-sends it unanswered, but only the next send reaches it', async () => {
    const scene = lesson();
    await scene.send('host-a1', 'host-b1');
    await scene.toggleTrunk();
    // The re-sent packet did end unanswered: the page shows it, the goal does not count it.
    const traces = scene.state().traces;
    const resent = traces[traces.length - 1]!;
    expect(resent.hops[resent.hops.length - 1]).toMatchObject({
      event: 'drop',
      reason: 'arp-no-reply',
    });
    expect(scene.byId('no-answer').reached).toBe(false);
    await scene.send('host-a1', 'host-b1');
    expect(scene.byId('no-answer').reached).toBe(true);
  });

  it('cross-vlan: restoring the trunk re-sends A1 → B1 delivered, but only the next send reaches it', async () => {
    const scene = lesson();
    await scene.toggleTrunk();
    await scene.send('host-a1', 'host-b1');
    await scene.toggleTrunk();
    const traces = scene.state().traces;
    expect(traces[traces.length - 1]!.status).toBe('delivered');
    expect(scene.byId('cross-vlan').reached).toBe(false);
    await scene.send('host-a1', 'host-b1');
    expect(scene.byId('cross-vlan').reached).toBe(true);
  });
});
