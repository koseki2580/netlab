/**
 * TC-2886 / TC-3066: the OSPF convergence lesson's challenges (REQ-449) are
 * reached only by what the simulation engine did with the learner's last probe.
 * Failing the link or changing R1's cost toward R2 rebuilds the network and its
 * engine, as the page does.
 */
import { describe, expect, it } from 'vitest';
import { buildOspfConvergenceTopology } from '../../src/scenarios/ospf-convergence';
import { simHarness } from '../networking/simHarness';
import {
  ospfConvergenceChallenges,
  ospfConvergenceLessonActions,
  ospfConvergenceObservation,
  withR1CostTowardR2,
} from './ospfConvergenceChallenges';

/** The lesson: its probe button, its link toggle and its cost choice (each a new network and engine). */
function lesson() {
  let linkDown = false;
  let cost = 1;
  const build = () => simHarness(withR1CostTowardR2(buildOspfConvergenceTopology(linkDown), cost));
  let harness = build();
  const challenges = () =>
    ospfConvergenceChallenges(
      ospfConvergenceObservation(harness.state(), harness.topology, linkDown),
    );
  return {
    challenges,
    byId: (id: string) => challenges().find((c) => c.id === id)!,
    sendProbe: () => ospfConvergenceLessonActions(harness.engine).sendProbe(),
    toggleLink: () => {
      linkDown = !linkDown;
      harness = build();
    },
    setCost: (value: number) => {
      cost = value;
      harness = build();
    },
  };
}

describe('TC-2886: backup-path is reached only by a probe the engine delivered with the link down', () => {
  it('none is reached before a probe is sent, nor by a probe on the cheap path', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['backup-path', false],
      ['via-r3-links-up', false],
    ]);
    await scene.sendProbe();
    expect(scene.challenges().some((c) => c.reached)).toBe(false);
  });

  it('a probe sent with the link down goes through R3; R1’s new and old routes are in the why', async () => {
    const scene = lesson();
    await scene.sendProbe();
    scene.toggleLink();
    // Failing the link alone sends nothing.
    expect(scene.byId('backup-path').reached).toBe(false);
    await scene.sendProbe();
    const reached = scene.byId('backup-path');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('C1 → R1 → R3 → R4 → C2');
    expect(reached.why.en).toContain('10.0.13.2 out of to-r3 at metric 5');
    expect(reached.why.en).toContain('10.0.12.2 at metric 3');
    expect(reached.why.ja).toContain(
      'R3 側のインタフェース（to-r3）から 10.0.13.2 へ、メトリック 5',
    );
  });
});

describe('TC-3066: via-r3-links-up needs R1’s cost toward R2 high enough that R3 wins outright', () => {
  it('near miss: the link down sends the probe through R3, but not with every link up', async () => {
    const scene = lesson();
    scene.toggleLink();
    await scene.sendProbe();
    expect(scene.byId('via-r3-links-up').reached).toBe(false);
  });

  it('near miss: cost 3 makes both totals 5 — R1 keeps two next hops (ECMP), so R3 is not the only one', async () => {
    const scene = lesson();
    scene.setCost(3);
    await scene.sendProbe();
    expect(scene.byId('via-r3-links-up').reached).toBe(false);
  });

  it('cost 5: through R2 adds up to 7, through R3 to 5; the probe goes C1 → R1 → R3 → R4 → C2', async () => {
    const scene = lesson();
    scene.setCost(5);
    await scene.sendProbe();
    const reached = scene.byId('via-r3-links-up');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'cost toward R2 at 5, the path through R2 adds up to 7, more than 5',
    );
    expect(reached.why.en).toContain('10.0.13.2 out of to-r3 at metric 5');
    expect(reached.why.en).toContain('C1 → R1 → R3 → R4 → C2');
    expect(reached.why.ja).toContain('R2 経由の合計は 7');
    expect(reached.why.ja).toContain('R3 側のインタフェース（to-r3）から');
  });

  it('is not credited once the cost goes back (a new network, no probe on screen)', async () => {
    const scene = lesson();
    scene.setCost(5);
    await scene.sendProbe();
    scene.setCost(1);
    expect(scene.byId('via-r3-links-up').reached).toBe(false);
  });
});
