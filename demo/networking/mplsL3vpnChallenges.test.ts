/**
 * TC-2896: the MPLS L3VPN lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did with the lesson's ping: the label stacks it
 * pushed, swapped and popped, and where it dropped the packet. Each control of
 * the lesson builds a new topology (PHP on/off, one router's label table cleared);
 * the engine runs headless on it here, driven by the lesson's own send.
 */
import { describe, expect, it } from 'vitest';
import {
  mplsL3vpnChallenges,
  mplsLessonActions,
  mplsObservation,
  type MplsRouter,
} from './mplsL3vpnChallenges';
import { mplsTopology } from './MplsL3vpnDemo';
import { simHarness } from './simHarness';

/** The lesson with its two controls set, as the page builds it. */
function lesson(php: boolean, cleared: MplsRouter | null = null) {
  const harness = simHarness(mplsTopology(php, cleared));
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
      ['reply-lost', false],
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
    const scene = lesson(false, 'p1');
    await scene.send();
    expect(scene.byId('two-labels-at-pe2').reached).toBe(false);
    expect(scene.byId('lost-in-core').reached).toBe(true);
  });

  it('lost-in-core: with P’s label table removed, P drops the packet for its top label', async () => {
    const scene = lesson(true, 'p1');
    await scene.send();
    const reached = scene.byId('lost-in-core');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('P received 16001 / 24010');
    expect(reached.why.en).toContain('the top label, 16001');
    expect(reached.why.en).toContain('(no label entry: mpls-no-label)');
    expect(reached.why.ja).toContain('16001');
    expect(scene.byId('reply-lost').reached).toBe(false);
  });
});

describe('TC-3073: lost-in-core needs a core router to drop the packet, not a PE', () => {
  it('near miss: PE2’s label table cleared — PE2 drops the VPN label 24010, which is the edge, not the core', async () => {
    const scene = lesson(true, 'pe2');
    const trace = await scene.send();
    expect(trace?.status).toBe('dropped');
    expect(scene.byId('lost-in-core').reached).toBe(false);
    expect(scene.byId('reply-lost').reached).toBe(false);
  });
});

describe('TC-3074: reply-lost is reached only when CE2 got the ping and the answer died on its own LSP', () => {
  it('PE1’s label table cleared: CE2 gets the ping, PE1 drops the answer’s 24020', async () => {
    const scene = lesson(true, 'pe1');
    const trace = await scene.send();
    expect(trace?.hops.some((hop) => hop.event === 'deliver' && hop.nodeId === 'ce2')).toBe(true);
    const reached = scene.byId('reply-lost');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The ping reached CE2');
    expect(reached.why.en).toContain('PE2 pushed 16011 / 24020');
    expect(reached.why.en).toContain('PE1 received 24020 but had no entry for 24020');
    expect(reached.why.ja).toContain('PE1 は 24020 を受け取りましたが');
    expect(scene.byId('lost-in-core').reached).toBe(false);
  });

  it('near miss: P’s table cleared kills the ping on the way there, before CE2', async () => {
    const scene = lesson(true, 'p1');
    await scene.send();
    expect(scene.byId('reply-lost').reached).toBe(false);
  });
});
