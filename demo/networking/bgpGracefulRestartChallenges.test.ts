/** REQ-449 — the BGP graceful restart challenges, checked by the restart model (TC-2662). */
import { describe, expect, it } from 'vitest';
import { LESSON_DEFAULTS } from './bgpGracefulRestart';
import { bgpGracefulRestartChallenges, type RestartTuning } from './bgpGracefulRestartChallenges';

const DEFAULTS: RestartTuning = {
  cpRestartMs: LESSON_DEFAULTS.cpRestartMs,
  restartTimeMs: LESSON_DEFAULTS.restartTimeMs,
};

const challenge = (tuning: RestartTuning, id: string) => {
  const found = bgpGracefulRestartChallenges(tuning).find((c) => c.id === id);
  if (!found) throw new Error(`no challenge ${id}`);
  return found;
};

describe('TC-2662: the BGP graceful restart challenges are reached by the timing the model says reaches them', () => {
  it('none is reached in the lesson’s restart (session back at 45 s, Restart Time 120 s)', () => {
    expect(bgpGracefulRestartChallenges(DEFAULTS).map((c) => c.reached)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('longest-safe-restart: back at 120 s loses nothing; at 135 s the stale routes go at 120 s and 30 s is lost', () => {
    const reached = challenge({ ...DEFAULTS, cpRestartMs: 120_000 }, 'longest-safe-restart');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('135 s');
    expect(reached.why.en).toContain('30 s is lost');
    expect(reached.why.ja).toContain('30 秒の断');
    expect(challenge({ ...DEFAULTS, cpRestartMs: 135_000 }, 'longest-safe-restart').reached).toBe(
      false,
    );
    expect(challenge({ ...DEFAULTS, cpRestartMs: 105_000 }, 'longest-safe-restart').reached).toBe(
      false,
    );
    expect(
      challenge({ cpRestartMs: 150_000, restartTimeMs: 150_000 }, 'longest-safe-restart').reached,
    ).toBe(false);
  });

  it('shortest-restart-time: a 180 s restart needs a 180 s Restart Time; 150 s loses 45 s', () => {
    const reached = challenge(
      { cpRestartMs: 180_000, restartTimeMs: 180_000 },
      'shortest-restart-time',
    );
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('195 s');
    expect(reached.why.en).toContain('45 s is lost');
    expect(
      challenge({ cpRestartMs: 180_000, restartTimeMs: 150_000 }, 'shortest-restart-time').reached,
    ).toBe(false);
    expect(
      challenge({ cpRestartMs: 180_000, restartTimeMs: 210_000 }, 'shortest-restart-time').reached,
    ).toBe(false);
    expect(
      challenge({ cpRestartMs: 90_000, restartTimeMs: 90_000 }, 'shortest-restart-time').reached,
    ).toBe(false);
  });

  it('saves-sixty: Restart Time 60 s with the session back at 90 s loses 45 s instead of 105 s', () => {
    const reached = challenge({ cpRestartMs: 90_000, restartTimeMs: 60_000 }, 'saves-sixty');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('105 s');
    expect(reached.why.en).toContain('loses 45 s');
    expect(reached.why.en).toContain('60 s');
    // Back in time: GR loses nothing.
    expect(challenge({ cpRestartMs: 60_000, restartTimeMs: 60_000 }, 'saves-sixty').reached).toBe(
      false,
    );
    // Late, but the Restart Time saves 90 s.
    expect(challenge({ cpRestartMs: 120_000, restartTimeMs: 90_000 }, 'saves-sixty').reached).toBe(
      false,
    );
  });
});

describe('TC-2743: the BGP GR find-the-time challenges ask for an estimate in seconds, the model’s 120 s and 180 s', () => {
  it('longest-safe-restart: 120 s reaches it; the gap says End-of-RIB at 135 s need not fit', () => {
    const estimate = challenge(DEFAULTS, 'longest-safe-restart').estimate;
    expect(estimate?.value).toBe(120);
    expect(estimate?.tolerance).toBe(0);
    expect(
      challenge({ ...DEFAULTS, cpRestartMs: estimate!.value * 1000 }, 'longest-safe-restart')
        .reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('End-of-RIB');
    expect(estimate?.gap.en).toContain('135 s');
    expect(estimate?.gap.ja).toContain('135 秒');
  });

  it('shortest-restart-time: 180 s reaches it; the gap names End-of-RIB at 195 s and 150 s losing 45 s', () => {
    const estimate = challenge(DEFAULTS, 'shortest-restart-time').estimate;
    expect(estimate?.value).toBe(180);
    expect(estimate?.tolerance).toBe(0);
    expect(
      challenge(
        { cpRestartMs: 180_000, restartTimeMs: estimate!.value * 1000 },
        'shortest-restart-time',
      ).reached,
    ).toBe(true);
    expect(estimate?.gap.en).toContain('195 s');
    expect(estimate?.gap.en).toContain('45 s is lost');
    expect(estimate?.gap.ja).toContain('45 秒の断');
  });

  it('saves-sixty asks for no estimate', () => {
    expect(challenge(DEFAULTS, 'saves-sixty').estimate).toBeUndefined();
  });
});

describe('TC-2827: the BGP GR estimates say which time in seconds they ask for, and an early and a late miss are explained by their own cause', () => {
  const est = (id: string) => challenge(DEFAULTS, id).estimate!;
  it('the questions name the time, the unit and the sliders’ ranges', () => {
    expect(est('longest-safe-restart').question?.ja).toBe(
      'まず予想：Restart Time 120 秒のまま、GR でも通信が失われない、セッションが戻るまでの最長の時間は何秒？（スライダーは 15〜240 秒、15 秒刻み）',
    );
    expect(est('shortest-restart-time').question?.ja).toBe(
      'まず予想：セッションが 180 秒で戻るとき、GR で通信が失われない最短の Restart Time は何秒？（スライダーは 30〜300 秒、30 秒刻み）',
    );
  });
  it('longest-safe-restart: early fits End-of-RIB in needlessly (135 s); late misses that the Restart Time counts from the drop', () => {
    expect(est('longest-safe-restart').gapLow?.en).toContain('End-of-RIB does not have to fit');
    expect(est('longest-safe-restart').gapLow?.en).toContain('135 s');
    expect(est('longest-safe-restart').gapHigh?.en).toContain('A session back at 135 s is late');
    expect(est('longest-safe-restart').gapHigh?.ja).toContain('切れた瞬間から数え');
  });
  it('shortest-restart-time: short deletes the routes before the session is back (150 s); long fits End-of-RIB (195 s) in needlessly', () => {
    expect(est('shortest-restart-time').gapLow?.en).toContain('With 150 s, R2 deletes');
    expect(est('shortest-restart-time').gapHigh?.en).toContain('End-of-RIB at 195 s');
    expect(est('shortest-restart-time').gapHigh?.ja).toContain('180 秒で足ります');
  });
});
