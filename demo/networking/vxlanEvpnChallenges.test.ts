/**
 * TC-2898: the VXLAN EVPN lesson's challenge (REQ-449) is reached only by
 * what the simulation engine did with the lesson's ping: the VNI it carried
 * across the underlay and the far VTEP's drop. The VNI button builds a new
 * topology; the engine runs headless on it here, driven by the lesson's send.
 */
import { describe, expect, it } from 'vitest';
import { vxlanEvpnChallenges, vxlanLessonActions, vxlanObservation } from './vxlanEvpnChallenges';
import { vxlanTopology } from './VxlanEvpnDemo';
import { simHarness } from './simHarness';

/** The lesson with the leaves' VNIs chosen, as the page builds it. */
function lesson(leaf2Vni: number, leaf1Vni = 10000) {
  const harness = simHarness(vxlanTopology(leaf2Vni, leaf1Vni));
  const challenges = () => vxlanEvpnChallenges(vxlanObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, ...vxlanLessonActions(harness.engine) };
}

describe('TC-2898: the VXLAN challenge is reached only by the far VTEP dropping the ping for its VNI', () => {
  it('is not reached before the ping is sent', () => {
    expect(
      lesson(20000)
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['vni-drop', false],
      ['vni-renumbered', false],
    ]);
  });

  it('near miss: with matching VNIs the ping crosses the fabric and is delivered', async () => {
    const scene = lesson(10000);
    const trace = await scene.send();
    expect(trace?.status).toBe('delivered');
    expect(scene.byId('vni-drop').reached).toBe(false);
  });

  it('with another VNI on Leaf2, the ping crosses the Spine and Leaf2 drops it', async () => {
    const scene = lesson(20000);
    await scene.send();
    const reached = scene.byId('vni-drop');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'Leaf1 VTEP wrapped the ping in UDP/4789 from 192.0.2.1 to 192.0.2.5 with VNI 10000',
    );
    expect(reached.why.en).toContain('Spine forwarded it');
    expect(reached.why.en).toContain('its own VNI is 20000, not 10000');
    expect(reached.why.en).toContain('(VNI mismatch: vxlan-vni-mismatch)');
    expect(reached.why.ja).toContain('自分の VNI は 20000');
  });
});

describe('TC-3071: the second VXLAN challenge is reached only by a ping delivered with both leaves on another, matching VNI', () => {
  it('near miss: the lesson as it opens delivers the ping in VNI 10000', async () => {
    const scene = lesson(10000);
    expect((await scene.send())?.status).toBe('delivered');
    expect(scene.byId('vni-renumbered').reached).toBe(false);
  });

  it('near miss: only Leaf1 moved to 30000 — Leaf2 drops the ping, so neither renumbered nor delivered', async () => {
    const scene = lesson(10000, 30000);
    expect((await scene.send())?.status).toBe('dropped');
    expect(scene.byId('vni-renumbered').reached).toBe(false);
    expect(scene.byId('vni-drop').reached).toBe(true);
  });

  it('both leaves on 30000: delivered, and the why names the VNI both VTEPs used', async () => {
    const scene = lesson(30000, 30000);
    expect((await scene.send())?.status).toBe('delivered');
    const reached = scene.byId('vni-renumbered');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Leaf1 VTEP wrapped the ping with VNI 30000');
    expect(reached.why.en).toContain('from 192.0.2.1 to 192.0.2.5');
    expect(reached.why.en).toContain('Leaf2 VTEP also uses VNI 30000');
    expect(reached.why.ja).toContain('Leaf2 VTEP も VNI 30000 を使っている');
    expect(scene.byId('vni-drop').reached).toBe(false);
  });
});
