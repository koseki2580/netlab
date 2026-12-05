/**
 * TC-2798: the ARP lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did on the learner's sends: its trace and the ARP tables
 * it kept. The engine runs headless here, driven the way the lesson drives it.
 */
import { describe, expect, it } from 'vitest';
import { basicArp } from '../../src/scenarios';
import type { NetworkTopology } from '../../src/types/topology';
import {
  ARP_ROUTED_TARGET,
  arpChallenges,
  arpLessonActions,
  arpObservation,
} from './arpChallenges';
import { ARP_LOCAL, type ArpScene } from './arpScenes';
import { simHarness } from './simHarness';

const SERVER_IP = ARP_ROUTED_TARGET;

/** One scene of the lesson, with its two buttons: the page's own actions. */
function lesson(topology: NetworkTopology, scene: ArpScene) {
  const harness = simHarness(topology);
  const challenges = () => arpChallenges(arpObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, ...arpLessonActions(harness.engine, scene) };
}

const routed = () => lesson(basicArp.topology, 'routed');
const local = () => lesson(ARP_LOCAL.topology, 'local');

describe('TC-2798: the ARP challenges are reached only by what the engine did on the learner’s sends', () => {
  it('none is reached before anything is sent, in either scene', () => {
    for (const scene of [routed(), local()]) {
      expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
        ['no-question', false],
        ['ask-target', false],
      ]);
    }
  });

  it('no-question: a second send that keeps the tables asks nothing; a fresh send asks', async () => {
    const scene = routed();
    await scene.send();
    expect(scene.byId('no-question').reached).toBe(false);
    await scene.send();
    expect(scene.byId('no-question').reached).toBe(false);
    await scene.sendAgain();
    const reached = scene.byId('no-question');
    expect(reached.reached).toBe(true);
    // The engine's tables: the Client's entry for the Router, the Router's for the Server.
    expect(reached.why.en).toContain('10.0.0.1 → 00:00:00:01:00:00');
    expect(reached.why.en).toContain(`${SERVER_IP} →`);
    expect(reached.why.ja).toContain('10.0.0.1 → 00:00:00:01:00:00');
  });

  it('ask-target: on one network the Client asks for the Printer itself; across a router it does not', async () => {
    const across = routed();
    await across.send();
    expect(across.byId('ask-target').reached).toBe(false);

    const scene = local();
    await scene.send();
    const reached = scene.byId('ask-target');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(ARP_LOCAL.target);
    // The Printer's MAC, from its answer, and the Router that heard the question and dropped it.
    expect(reached.why.en).toContain('aa:00:00:00:00:20');
    expect(reached.why.en).toContain('Router');
    expect(reached.why.ja).toContain('aa:00:00:00:00:20');
  });

  it('ask-target is not reached by a send on one network that asks nothing', async () => {
    const scene = local();
    await scene.send();
    await scene.sendAgain();
    expect(scene.byId('ask-target').reached).toBe(false);
    expect(scene.byId('no-question').reached).toBe(true);
  });
});

describe('TC-3056: the no-question why lists what each device knew in natural Japanese', () => {
  it('devices are separated by ／ and entries by 、, never by "; "', async () => {
    const scene = routed();
    await scene.send();
    await scene.sendAgain();
    const { why } = scene.byId('no-question');
    expect(why.ja).not.toContain('; ');
    expect(why.ja).toMatch(/Client：10\.0\.0\.1 → 00:00:00:01:00:00.*／Router：/);
    expect(why.en).toMatch(/Client: 10\.0\.0\.1 → 00:00:00:01:00:00.*; Router: /);
  });
});
