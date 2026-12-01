/**
 * TC-2896: the MPLS L3VPN lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did with the lesson's ping: the label stacks it
 * pushed, swapped and popped, and where it dropped the packet. Each button of
 * the lesson builds a new topology (PHP on/off, P's label table kept/removed);
 * the engine runs headless on it here, driven by the lesson's own send.
 */
import { describe, expect, it } from 'vitest';
import { mplsL3vpnChallenges, mplsLessonActions, mplsObservation } from './mplsL3vpnChallenges';
import { mplsTopology } from './MplsL3vpnDemo';
import { simHarness } from './simHarness';

/** The lesson with its two toggles set, as the page builds it. */
function lesson(php: boolean, pHasLabels = true) {
  const harness = simHarness(mplsTopology(php, pHasLabels));
  const challenges = () => mplsL3vpnChallenges(mplsObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, ...mplsLessonActions(harness.engine) };
}

describe('TC-2896: the MPLS L3VPN challenges are reached only by what the engine did with the labels', () => {
  it('none is reached before the ping is sent', () => {
    expect(
      lesson(true)
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['two-labels-at-pe2', false],
      ['lost-in-core', false],
    ]);
  });

  it('the lesson as it opens (PHP on, labels in P) reaches neither: P pops, PE2 gets one label', async () => {
    const scene = lesson(true);
    const trace = await scene.send();
    expect(trace?.status).toBe('delivered');
    expect(scene.byId('two-labels-at-pe2').reached).toBe(false);
    expect(scene.byId('lost-in-core').reached).toBe(false);
  });

  it('two-labels-at-pe2: with PHP off, P swaps and PE2 receives both labels', async () => {
    const scene = lesson(false);
    await scene.send();
    const reached = scene.byId('two-labels-at-pe2');
    expect(reached.reached).toBe(true);
    // The engine's stacks: pushed by PE1, swapped by P, two lookups at PE2.
    expect(reached.why.en).toContain('PE1 pushed 16001 / 24010');
    expect(reached.why.en).toContain('P did a swap and sent 16002 / 24010');
    expect(reached.why.en).toContain('PE2 received 16002 / 24010 and made 2 label lookups');
    expect(reached.why.ja).toContain('16002 / 24010');
    expect(reached.why.ja).toContain('2 回調べました');
  });

  it('two-labels-at-pe2 is not reached when P has no labels, though PHP is off', async () => {
    const scene = lesson(false, false);
    await scene.send();
    expect(scene.byId('two-labels-at-pe2').reached).toBe(false);
    expect(scene.byId('lost-in-core').reached).toBe(true);
  });

  it('lost-in-core: with P’s label table removed, P drops the packet for its top label', async () => {
    const scene = lesson(true, false);
    await scene.send();
    const reached = scene.byId('lost-in-core');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('P received 16001 / 24010');
    expect(reached.why.en).toContain('the top label, 16001');
    expect(reached.why.en).toContain('mpls-no-label');
    expect(reached.why.ja).toContain('16001');
  });
});
