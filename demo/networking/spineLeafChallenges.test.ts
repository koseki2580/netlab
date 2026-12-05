/** REQ-449/450 — the spine-leaf lesson's challenges (TC-3100, TC-3101). */
import { describe, expect, it } from 'vitest';
import type { Fabric } from './spineLeaf';
import { spineLeafChallenges } from './spineLeafChallenges';

/** The fabric when the lab first appears: 8 leaves, 4 spines, S2 down. */
const INITIAL: Fabric = { leaves: 8, spines: 4, failed: 1 };

const challenge = (fabric: Fabric, id: string) => {
  const found = spineLeafChallenges(fabric).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-3100: the spine-leaf challenges are reached only by fabrics the model says reach them', () => {
  it('no challenge is reached in the lab’s initial fabric', () => {
    expect(spineLeafChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false]);
  });

  it('one-down-3-to-1: five spines with one down give 400 Gbit/s, 3 : 1', () => {
    const reaching = { ...INITIAL, spines: 5 };
    expect(challenge(reaching, 'one-down-3-to-1').reached).toBe(true);
    expect(challenge(reaching, 'one-down-3-to-1').why.en).toContain('400 Gbit/s up, 3 : 1');
    expect(challenge(reaching, 'one-down-3-to-1').why.ja).toContain('400 Gbit/s、3 : 1');
    // The leaves do not matter.
    expect(challenge({ ...reaching, leaves: 2 }, 'one-down-3-to-1').reached).toBe(true);
    // Six spines also reach 3 : 1, but not with the fewest.
    expect(challenge({ ...INITIAL, spines: 6 }, 'one-down-3-to-1').reached).toBe(false);
    // Five spines with none down is not the goal's failure.
    expect(challenge({ ...reaching, failed: 0 }, 'one-down-3-to-1').reached).toBe(false);
  });

  it('six-spines-most-down: three of six down leave 300 Gbit/s, 4 : 1', () => {
    const reaching = { ...INITIAL, spines: 6, failed: 3 };
    expect(challenge(reaching, 'six-spines-most-down').reached).toBe(true);
    expect(challenge(reaching, 'six-spines-most-down').why.en).toContain('300 Gbit/s up');
    expect(challenge(reaching, 'six-spines-most-down').why.en).toContain('4 : 1');
    expect(challenge(reaching, 'six-spines-most-down').why.ja).toContain('300 Gbit/s');
    // Two down is still within 4 : 1, but not the most.
    expect(challenge({ ...reaching, failed: 2 }, 'six-spines-most-down').reached).toBe(false);
    // Four down: 200 Gbit/s, 6 : 1.
    expect(challenge({ ...reaching, failed: 4 }, 'six-spines-most-down').reached).toBe(false);
  });
});

describe('TC-3101: the spine-leaf find-the-count challenges ask for an estimate whose value is the model’s reaching count', () => {
  it('one-down-3-to-1 asks for 5 spines, and 5 spines with one down reach it', () => {
    const estimate = challenge(INITIAL, 'one-down-3-to-1').estimate;
    expect(estimate?.value).toBe(5);
    expect(estimate?.tolerance).toBe(0);
    expect(challenge({ ...INITIAL, spines: estimate!.value }, 'one-down-3-to-1').reached).toBe(
      true,
    );
    // The naive 1,200 / 3 / 100 = 4 forgets the spine that is down.
    expect(estimate?.gapLow?.en).toContain('one more is down');
    expect(estimate?.gap.ja).toContain('故障中の 1 台を足して 5 台');
  });

  it('six-spines-most-down asks for 3 failures, and 3 failures of 6 reach it', () => {
    const estimate = challenge(INITIAL, 'six-spines-most-down').estimate;
    expect(estimate?.value).toBe(3);
    expect(
      challenge({ ...INITIAL, spines: 6, failed: estimate!.value }, 'six-spines-most-down').reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('1200 / 4 = 300 Gbit/s');
  });
});
