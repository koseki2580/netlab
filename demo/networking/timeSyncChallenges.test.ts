/** REQ-449 — the time-sync lesson's challenges (TC-2638). */
import { describe, expect, it } from 'vitest';
import { timeSyncChallenges, type TimeSyncChallengeState } from './timeSyncChallenges';

/** The lesson's settings when its sliders first appear: 14 ms out, Sync waits 400 µs. */
const INITIAL: TimeSyncChallengeState = { forward: 14, syncWaitUs: 400 };

const challenge = (state: TimeSyncChallengeState, id: string) => {
  const found = timeSyncChallenges(state).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2638: the time-sync challenges are reached only by settings the model says reach them', () => {
  it('no challenge is reached in the lesson’s initial settings', () => {
    expect(timeSyncChallenges(INITIAL).map((c) => c.reached)).toEqual([false, false, false]);
  });

  it('exact: 4 ms out matches the 4 ms back, so NTP computes +25 ms', () => {
    const reaching = { ...INITIAL, forward: 4 };
    expect(challenge(reaching, 'exact').reached).toBe(true);
    expect(challenge(reaching, 'exact').why.en).toContain('+25 ms');
    expect(challenge(reaching, 'exact').why.ja).toContain('+25 ms');
    // 6 ms out leaves 1 ms of error.
    expect(challenge({ ...INITIAL, forward: 6 }, 'exact').reached).toBe(false);
  });

  it('worst-case: 0 ms out puts the error −2 ms at the bound ±2 ms', () => {
    const reaching = { ...INITIAL, forward: 0 };
    expect(challenge(reaching, 'worst-case').reached).toBe(true);
    expect(challenge(reaching, 'worst-case').why.en).toContain('−2 ms');
    expect(challenge(reaching, 'worst-case').why.en).toContain('±2 ms');
    // 2 ms out: error −1 ms, bound ±3 ms.
    expect(challenge({ ...INITIAL, forward: 2 }, 'worst-case').reached).toBe(false);
  });

  it('ordinary-switch: a 20 µs Sync wait leaves the slave −50 ns off', () => {
    const reaching = { ...INITIAL, syncWaitUs: 20 };
    expect(challenge(reaching, 'ordinary-switch').reached).toBe(true);
    expect(challenge(reaching, 'ordinary-switch').why.en).toContain('−50 ns');
    expect(challenge(reaching, 'ordinary-switch').why.ja).toContain('−50 ns');
    // 40 µs: the slave is 9,950 ns off.
    expect(challenge({ ...INITIAL, syncWaitUs: 40 }, 'ordinary-switch').reached).toBe(false);
    expect(challenge({ ...INITIAL, syncWaitUs: 0 }, 'ordinary-switch').reached).toBe(false);
  });
});

describe('TC-2712: the ordinary-switch challenge shows microsecond values in µs, not as thousands of ns', () => {
  it('a 20 µs Sync wait reads “20 µs”, not “20,000 ns”; the goal’s limit reads “1 µs”', () => {
    const reached = challenge({ ...INITIAL, syncWaitUs: 20 }, 'ordinary-switch');
    for (const text of [reached.why.en, reached.why.ja]) {
      expect(text).toContain('20 µs');
      expect(text).not.toContain('20,000 ns');
      expect(text).toContain('−50 ns');
    }
    expect(reached.goal.en).toContain('1 µs');
    expect(reached.goal.en).not.toContain('1,000 ns');
    expect(reached.goal.ja).toContain('1 µs');
  });
});

describe('TC-2713: the worst-case challenge says a 0 ms one-way trip is a bound no real path reaches', () => {
  it('the why at 0 ms out says so in both languages', () => {
    const reached = challenge({ ...INITIAL, forward: 0 }, 'worst-case');
    expect(reached.why.ja).toContain('現実には片道 0 ms はないので、これは届かない上限です。');
    expect(reached.why.en).toContain('no real one-way trip takes 0 ms');
  });
});
