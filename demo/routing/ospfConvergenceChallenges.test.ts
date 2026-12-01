/**
 * TC-2886: the OSPF convergence lesson's challenges (REQ-449) are reached only
 * by what the simulation engine did with the learner's probes. Failing the link
 * rebuilds the network and its engine, as the page does; the runs are recorded
 * the way the page records them.
 */
import { describe, expect, it } from 'vitest';
import { buildOspfConvergenceTopology } from '../../src/scenarios/ospf-convergence';
import { currentTrace } from '../networking/simChallengeKit';
import { simHarness } from '../networking/simHarness';
import { probePath } from './OspfConvergenceDemo';
import {
  ospfConvergenceChallenges,
  ospfConvergenceLessonActions,
  ospfConvergenceObservation,
  type OspfProbeRun,
} from './ospfConvergenceChallenges';

/** The lesson: its probe button, its link toggle (a new network and engine), its record of runs. */
function lesson() {
  let linkDown = false;
  let harness = simHarness(buildOspfConvergenceTopology(linkDown));
  const runs: OspfProbeRun[] = [];
  const challenges = () =>
    ospfConvergenceChallenges(
      ospfConvergenceObservation(harness.state(), harness.topology, linkDown, runs),
    );
  return {
    challenges,
    byId: (id: string) => challenges().find((c) => c.id === id)!,
    sendProbe: async () => {
      await ospfConvergenceLessonActions(harness.engine).sendProbe();
      const trace = currentTrace(harness.state())!;
      runs.push({ packetId: trace.packetId, linkDown, path: probePath(trace) });
    },
    toggleLink: () => {
      linkDown = !linkDown;
      harness = simHarness(buildOspfConvergenceTopology(linkDown));
    },
  };
}

describe('TC-2886: the OSPF convergence challenges are reached only by what the engine did with the probes', () => {
  it('none is reached before a probe is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['backup-path', false],
      ['back-to-primary', false],
    ]);
  });

  it('backup-path: a probe sent with the link down goes through R3; R1’s new and old routes are in the why', async () => {
    const scene = lesson();
    await scene.sendProbe();
    expect(scene.byId('backup-path').reached).toBe(false);
    scene.toggleLink();
    // Failing the link alone sends nothing.
    expect(scene.byId('backup-path').reached).toBe(false);
    await scene.sendProbe();
    const reached = scene.byId('backup-path');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('C1 → R1 → R3 → R4 → C2');
    expect(reached.why.en).toContain('10.0.13.2 out of to-r3 at metric 5');
    expect(reached.why.en).toContain('10.0.12.2 at metric 3');
    expect(reached.why.ja).toContain('メトリック 5');
  });

  it('back-to-primary: restoring the link and probing again returns to R2; a first probe on the cheap path does not count', async () => {
    const scene = lesson();
    await scene.sendProbe();
    expect(scene.byId('back-to-primary').reached).toBe(false);
    scene.toggleLink();
    await scene.sendProbe();
    expect(scene.byId('back-to-primary').reached).toBe(false);
    scene.toggleLink();
    await scene.sendProbe();
    const reached = scene.byId('back-to-primary');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('C1 → R1 → R2 → R4 → C2');
    expect(reached.why.en).toContain('C1 → R1 → R3 → R4 → C2');
    expect(reached.why.en).toContain('10.0.12.2 out of to-r2 at metric 3');
    expect(reached.why.ja).toContain('C1 → R1 → R3 → R4 → C2');
  });
});
