/**
 * TC-2876: the RSTP and MSTP lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did on the learner's ping: the path its trace took
 * through the spanning tree of the view chosen (link cut, MST instance). The
 * engine runs headless here, on the topology each view gives the page.
 */
import { describe, expect, it } from 'vitest';
import type { NetworkTopology } from '../../src/types/topology';
import { MST_INSTANCES, rstpTopology, withLinkCut } from './rstpLesson';
import { rstpChallenges, rstpLessonActions, rstpObservation } from './rstpChallenges';
import { simHarness, withSpanningTree } from './simHarness';

/** One view of the lesson, with its ping button. */
function view(topology: NetworkTopology) {
  const harness = simHarness(withSpanningTree(topology));
  const challenges = () => rstpChallenges(rstpObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    challenges,
    byId,
    ...rstpLessonActions(harness.engine, harness.sendPacket, harness.topology),
  };
}

const normal = () => view(rstpTopology());
const cut = () => view(withLinkCut('switch-c', 'ca'));
const instance = (id: 1 | 2) => view(rstpTopology(MST_INSTANCES[id - 1]!.priorities));

describe('TC-2876: the RSTP challenges are reached only by the path the engine took', () => {
  it('none is reached before anything is sent', () => {
    expect(
      normal()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['take-over', false],
      ['mst-detour', false],
    ]);
  });

  it('take-over: with A–C cut, the ping goes through Switch B on Switch C’s new root port', async () => {
    const scene = cut();
    await scene.pingAC();
    const reached = scene.byId('take-over');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Switch C fa0/1 (→ Switch A) is down');
    expect(reached.why.en).toContain('Switch C fa0/2 (→ Switch B)');
    expect(reached.why.en).toContain('Host A → Switch A → Switch B → Switch C → Host C');
    expect(reached.why.ja).toContain('Switch C fa0/2 (→ Switch B)');
  });

  it('take-over is not reached by a ping with the link up', async () => {
    const scene = normal();
    await scene.pingAC();
    expect(scene.byId('take-over').reached).toBe(false);
  });

  it('mst-detour: in instance 2 (root Switch B) A → C rests A–C and goes through Switch B', async () => {
    const scene = instance(2);
    await scene.pingAC();
    const reached = scene.byId('mst-detour');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The root bridge is Switch B (4096/');
    expect(reached.why.en).toContain('Host A → Switch A → Switch B → Switch C → Host C');
  });

  it('mst-detour is not reached in instance 1, nor by cutting the link', async () => {
    const one = instance(1);
    await one.pingAC();
    expect(one.byId('mst-detour').reached).toBe(false);

    const down = cut();
    await down.pingAC();
    expect(down.byId('mst-detour').reached).toBe(false);
  });
});
