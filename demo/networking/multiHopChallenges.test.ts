/**
 * TC-2884: the multi-hop lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did with the learner's ping of a chosen TTL:
 * which router took the TTL to 0, or with what TTL the Server received it.
 */
import { describe, expect, it } from 'vitest';
import { MULTI_HOP_DEMO_TOPOLOGY } from '../routing/MultiHopDemo';
import {
  multiHopChallenges,
  multiHopLessonActions,
  multiHopObservation,
  type MultiHopSend,
} from './multiHopChallenges';
import { simHarness } from './simHarness';

/** The lesson with its two buttons; the page remembers which one sent last. */
function lesson() {
  const harness = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
  const actions = multiHopLessonActions(harness.engine);
  let lastSend: MultiHopSend | null = null;
  const challenges = () =>
    multiHopChallenges(multiHopObservation(harness.state(), harness.topology, lastSend));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    challenges,
    byId,
    ping: async (ttl: number) => {
      lastSend = 'ping';
      await actions.ping(ttl);
    },
    traceroute: async () => {
      lastSend = 'traceroute';
      await actions.traceroute();
    },
  };
}

describe('TC-2884: the multi-hop challenges are reached only by what the engine did with the learner’s ping', () => {
  it('none is reached before a send, nor by the traceroute', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['second-router', false],
      ['smallest-ttl', false],
    ]);
    await scene.traceroute();
    expect(scene.challenges().every((c) => !c.reached)).toBe(true);
  });

  it('second-router: TTL 2 makes R-2 answer; TTL 1 makes R-1 answer', async () => {
    const scene = lesson();
    await scene.ping(1);
    expect(scene.byId('second-router').reached).toBe(false);
    await scene.ping(2);
    const reached = scene.byId('second-router');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('with TTL 2. R-1 took one off');
    expect(reached.why.en).toContain('reached R-2 with TTL 1');
    expect(reached.why.en).toContain('from 172.16.0.2');
    expect(reached.why.ja).toContain('172.16.0.2');
  });

  it('smallest-ttl: TTL 3 reaches the Server with 1 left; TTL 4 reaches it with TTL to spare', async () => {
    const scene = lesson();
    await scene.ping(4);
    expect(scene.byId('smallest-ttl').reached).toBe(false);
    await scene.ping(2);
    expect(scene.byId('smallest-ttl').reached).toBe(false);
    await scene.ping(3);
    const reached = scene.byId('smallest-ttl');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('You sent TTL 3. R-1 and R-2 each took one off');
    expect(reached.why.en).toContain('With TTL 2, R-2 would have');
    expect(reached.why.ja).toContain('TTL 3');
  });
});
