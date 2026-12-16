import { describe, expect, it } from 'vitest';
import { greTopology } from './GreDemo';
import { greChallenges, greLessonActions, greWhy, readGreRun } from './greLesson';
import { simHarness } from './simHarness';

/** The lesson's send on a network with these keys, headless. */
async function sent(siteAKey: number, siteBKey: number) {
  const trace = await greLessonActions(simHarness(greTopology(siteBKey, siteAKey)).engine).send();
  const run = readGreRun(trace, siteBKey)!;
  const reached = greChallenges(trace, siteBKey)
    .filter((challenge) => challenge.reached)
    .map((challenge) => challenge.id);
  return { run, why: greWhy(run), reached };
}

describe('TC-3540: the GRE lesson answers from what the simulator did (REQ-640)', () => {
  it('equal keys: the underlay reads the outer address and Host B gets the ping', async () => {
    const { run, why, reached } = await sent(100, 100);
    expect(run).toMatchObject({ read: 'outer', end: 'host-b', key: 100 });
    for (const text of [why.en, why.ja]) {
      expect(text).toContain('198.51.100.1 → 198.51.100.6');
      expect(text).toContain('28');
      expect(text).toContain('1472');
    }
    expect(reached).toEqual([]);
  });

  it('different keys: Site B drops it, and the reason names both keys', async () => {
    const { run, why, reached } = await sent(100, 200);
    expect(run).toMatchObject({ read: 'outer', end: 'site-b', key: 100, siteBKey: 200 });
    for (const text of [why.en, why.ja]) {
      expect(text).toContain('100');
      expect(text).toContain('200');
    }
    expect(why.en).toContain('nothing comes back');
    expect(reached).toEqual(['gre-key-drop']);
  });

  it('both ends on another key deliver the ping', async () => {
    const { run, reached } = await sent(300, 300);
    expect(run.end).toBe('host-b');
    expect(reached).toEqual(['gre-rekeyed']);
  });

  it('nothing is reached before the ping is sent', () => {
    expect(greChallenges(null, 200).some((challenge) => challenge.reached)).toBe(false);
  });
});
