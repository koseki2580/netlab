/**
 * TC-2874: the spanning-tree lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did on the learner's pings: the path its trace
 * took through the spanning tree it forwarded by. The engine runs headless
 * here, on the topology the page builds from its priorities and port toggles.
 */
import { describe, expect, it } from 'vitest';
import {
  buildTopology,
  DEFAULT_PRIORITIES,
  markSpanningTreeLinks,
  type SwitchId,
} from './StpLoopDemo';
import { stpChallenges, stpLessonActions, stpObservation } from './stpChallenges';
import { simHarness, withSpanningTree } from './simHarness';

const NO_DISABLED: Record<SwitchId, string[]> = { 'switch-a': [], 'switch-b': [], 'switch-c': [] };

/** The lesson with these controls set: the engine the page rebuilds, and its ping buttons. */
function lesson(
  priorities: Partial<Record<SwitchId, number>> = {},
  disabled: Record<SwitchId, string[]> = NO_DISABLED,
) {
  const topology = markSpanningTreeLinks(
    buildTopology({ ...DEFAULT_PRIORITIES, ...priorities }, disabled),
  );
  const harness = simHarness(withSpanningTree(topology));
  const challenges = () => stpChallenges(stpObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  const { ping } = stpLessonActions(harness.engine, harness.sendPacket, harness.topology);
  return { challenges, byId, ping };
}

describe('TC-2874: the spanning-tree challenges are reached only by the path the engine took', () => {
  it('none is reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['direct-bc', false],
      ['ab-via-c', false],
    ]);
  });

  it('direct-bc: with Switch B made root, B → C goes over the B–C link', async () => {
    const before = lesson();
    await before.ping('host-b', 'host-c');
    expect(before.byId('direct-bc').reached).toBe(false);

    const scene = lesson({ 'switch-b': 0 });
    await scene.ping('host-b', 'host-c');
    const reached = scene.byId('direct-bc');
    expect(reached.reached).toBe(true);
    // The engine's root, the port it blocks now, and the path the ping took.
    expect(reached.why.en).toContain('Switch B (0/');
    expect(reached.why.en).toContain('Switch C fa0/1 (→ Switch A)');
    expect(reached.why.en).toContain('Host B → Switch B → Switch C → Host C');
    expect(reached.why.ja).toContain('Host B → Switch B → Switch C → Host C');
  });

  it('direct-bc is not reached by shutting a port instead of moving the root', async () => {
    const scene = lesson({}, { ...NO_DISABLED, 'switch-a': ['ab'] });
    await scene.ping('host-b', 'host-c');
    expect(scene.byId('direct-bc').reached).toBe(false);
  });

  it('ab-via-c: with Switch C made root, A → B goes round through Switch C', async () => {
    const scene = lesson({ 'switch-c': 0 });
    await scene.ping('host-a', 'host-b');
    const reached = scene.byId('ab-via-c');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Switch C (0/');
    expect(reached.why.en).toContain('Switch B fa0/1 (→ Switch A)');
    expect(reached.why.en).toContain('Host A → Switch A → Switch C → Switch B → Host B');
  });

  it('ab-via-c is not reached with Switch B made root: A → B goes straight', async () => {
    const scene = lesson({ 'switch-b': 0 });
    await scene.ping('host-a', 'host-b');
    expect(scene.byId('ab-via-c').reached).toBe(false);
  });
});

describe('TC-3041: the why says why that end of the link is the one blocked', () => {
  it('a tie on cost to the root goes to the lower bridge ID, named with both numbers', async () => {
    const scene = lesson({ 'switch-c': 0 });
    await scene.ping('host-a', 'host-b');
    const why = scene.byId('ab-via-c').why;
    // A and B are both one link (cost 19) from root C; A's bridge ID 4096/… beats B's 32768/….
    expect(why.en).toContain('On the Switch A – Switch B link both ends are 19 from the root');
    expect(why.en).toContain('the lower bridge ID, Switch A (4096/02:00:00:0a:00:01)');
    expect(why.en).toContain('so Switch B fa0/1 (→ Switch A) is blocked');
    expect(why.ja).toContain(
      'Switch A – Switch B のリンクでは、両端ともルートまでのコストが同じ 19 なので、ブリッジ ID の小さい Switch A（4096/02:00:00:0a:00:01）側が指定ポートになり、Switch B fa0/1（→ Switch A）が遮断されます',
    );
  });

  it('follows the root the learner chose: with Switch B root, Switch C’s end of A–C is blocked', async () => {
    const scene = lesson({ 'switch-b': 0 });
    await scene.ping('host-b', 'host-c');
    const why = scene.byId('direct-bc').why;
    expect(why.en).toContain('On the Switch A – Switch C link both ends are 19 from the root');
    expect(why.en).toContain('so Switch C fa0/1 (→ Switch A) is blocked');
  });
});

describe('TC-3042: in Japanese a port is written with full-width parentheses, like the rest of the page', () => {
  it('the Japanese why has no ASCII parentheses', async () => {
    const scene = lesson({ 'switch-b': 0 });
    await scene.ping('host-b', 'host-c');
    const { ja } = scene.byId('direct-bc').why;
    expect(ja).toContain('Switch C fa0/1（→ Switch A）');
    expect(ja).not.toMatch(/[()]/);
  });
});
