/**
 * The BGP graceful restart lesson's challenges (REQ-449): goals reached with
 * the control-plane restart's two sliders, how long the session takes to come
 * back and the Restart Time R1 advertises. Every `reached` and every number in
 * `why` comes from the model in bgpGracefulRestart.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import { LESSON_DEFAULTS, scenario, simulate } from './bgpGracefulRestart';

export interface RestartTuning {
  /** Until the session is back up, ms. */
  readonly cpRestartMs: number;
  /** The Restart Time R1 advertises, ms. */
  readonly restartTimeMs: number;
}

/** The sliders' steps, ms. */
const CP_STEP_MS = 15_000;
const RT_STEP_MS = 30_000;
/** The sliders' ranges, ms. */
const CP_MAX_MS = 240_000;
const RT_MAX_MS = 300_000;
/** The slow restart of the second challenge, ms. */
const SLOW_RESTART_MS = 180_000;
/** How much GR must still save in the third challenge, ms. */
const SAVED_MS = 60_000;

const secs = (ms: number) => Number((ms / 1000).toFixed(1));
const run = (gr: boolean, tuning: RestartTuning) => simulate(scenario({ gr, ...tuning }));

/** A slider's values, ms. */
const sliderValues = (min: number, max: number, step: number) =>
  Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
/** The model's answers to the two find-the-value challenges, ms. */
const LONGEST_SAFE_MS = sliderValues(CP_STEP_MS, CP_MAX_MS, CP_STEP_MS)
  .filter(
    (cpRestartMs) =>
      run(true, { cpRestartMs, restartTimeMs: LESSON_DEFAULTS.restartTimeMs }).lossMs === 0,
  )
  .reduce((a, b) => Math.max(a, b));
const SHORTEST_RT_MS = sliderValues(RT_STEP_MS, RT_MAX_MS, RT_STEP_MS)
  .filter(
    (restartTimeMs) => run(true, { cpRestartMs: SLOW_RESTART_MS, restartTimeMs }).lossMs === 0,
  )
  .reduce((a, b) => Math.min(a, b));
const SECONDS = { en: 's', ja: '秒' } as const;

export function bgpGracefulRestartChallenges(tuning: RestartTuning): Challenge[] {
  const d = LESSON_DEFAULTS;
  const gr = run(true, tuning);
  const noGr = run(false, tuning);
  const laterSession = run(true, { ...tuning, cpRestartMs: tuning.cpRestartMs + CP_STEP_MS });
  const shorterRt = run(true, { ...tuning, restartTimeMs: tuning.restartTimeMs - RT_STEP_MS });
  const saved = noGr.lossMs - gr.lossMs;
  // The answers' runs, and one step past each, for the estimates' explanations.
  const safe = run(true, { cpRestartMs: LONGEST_SAFE_MS, restartTimeMs: d.restartTimeMs });
  const tight = run(true, { cpRestartMs: SLOW_RESTART_MS, restartTimeMs: SHORTEST_RT_MS });
  const tooTight = run(true, {
    cpRestartMs: SLOW_RESTART_MS,
    restartTimeMs: SHORTEST_RT_MS - RT_STEP_MS,
  });
  const late = run(true, {
    cpRestartMs: LONGEST_SAFE_MS + CP_STEP_MS,
    restartTimeMs: d.restartTimeMs,
  });

  // 1. Restart Time as advertised by default; the slowest session that GR still covers.
  const longestSafe =
    tuning.restartTimeMs === d.restartTimeMs && gr.lossMs === 0 && laterSession.lossMs > 0;

  // 2. A 180 s restart; the shortest Restart Time that still loses nothing.
  const shortestRt =
    tuning.cpRestartMs === SLOW_RESTART_MS && gr.lossMs === 0 && shorterRt.lossMs > 0;

  // 3. GR loses traffic, yet saves exactly 60 s compared with no GR.
  const savesSixty = gr.lossMs > 0 && saved === SAVED_MS;

  return [
    {
      id: 'longest-safe-restart',
      goal: {
        en: `Keep “Restart Time (with GR)” at ${secs(d.restartTimeMs)} s and find the longest time for the session to come back, to ${secs(CP_STEP_MS)} s, with which GR still loses no traffic.`,
        ja: `「Restart Time（GR あり）」は ${secs(d.restartTimeMs)} 秒のままで、GR でも通信が失われない、セッションが戻るまでの最長の時間を ${secs(CP_STEP_MS)} 秒単位で見つけてください。`,
      },
      hint: {
        en: 'What does the helper do with the stale routes if the session is not back in time, and from when does that time count?',
        ja: 'セッションが期限までに戻らないと、ヘルパーは stale の経路をどうしますか。その期限はいつから数えるでしょう。',
      },
      reached: longestSafe,
      why: {
        en: `The session is back at ${secs(tuning.cpRestartMs)} s, within the ${secs(tuning.restartTimeMs)} s Restart Time, so R2 keeps the stale routes until End-of-RIB at ${secs(gr.refreshedMs ?? 0)} s and loses nothing. Back at ${secs(tuning.cpRestartMs + CP_STEP_MS)} s, R2 deletes the stale routes at ${secs(laterSession.deletedMs ?? 0)} s and ${secs(laterSession.lossMs)} s is lost until End-of-RIB at ${secs(laterSession.refreshedMs ?? 0)} s.`,
        ja: `セッションは ${secs(tuning.cpRestartMs)} 秒で戻り、Restart Time ${secs(tuning.restartTimeMs)} 秒以内なので、R2 は ${secs(gr.refreshedMs ?? 0)} 秒の End-of-RIB まで stale の経路を残し、通信は失われません。${secs(tuning.cpRestartMs + CP_STEP_MS)} 秒で戻ると、R2 は ${secs(laterSession.deletedMs ?? 0)} 秒に stale の経路を消し、${secs(laterSession.refreshedMs ?? 0)} 秒の End-of-RIB まで ${secs(laterSession.lossMs)} 秒の断になります。`,
      },
      estimate: {
        unit: SECONDS,
        value: secs(LONGEST_SAFE_MS),
        // Zero: the answer is the Restart Time itself, which a correct reading gives exactly;
        // one slider step later already loses traffic.
        tolerance: 0,
        question: {
          en: `First, estimate: with a Restart Time of ${secs(d.restartTimeMs)} s, what is the longest time, in seconds, for the session to come back with which GR still loses no traffic? (The slider runs from ${secs(CP_STEP_MS)} to ${secs(CP_MAX_MS)} s in ${secs(CP_STEP_MS)} s steps.)`,
          ja: `まず予想：Restart Time ${secs(d.restartTimeMs)} 秒のまま、GR でも通信が失われない、セッションが戻るまでの最長の時間は何秒？（スライダーは ${secs(CP_STEP_MS)}〜${secs(CP_MAX_MS)} 秒、${secs(CP_STEP_MS)} 秒刻み）`,
        },
        gapLow: {
          en: `Too early: End-of-RIB does not have to fit in the Restart Time. The ${secs(d.restartTimeMs)} s only has to cover the session coming back; once it is up, R2 keeps the stale routes until End-of-RIB, even ${secs(d.eorAfterMs)} s later at ${secs(safe.refreshedMs ?? 0)} s. So a session back at ${secs(LONGEST_SAFE_MS)} s still loses nothing.`,
          ja: `早すぎます。End-of-RIB まで Restart Time に収める必要はありません。${secs(d.restartTimeMs)} 秒が覆えばよいのはセッションが戻るところまでで、戻れば R2 は End-of-RIB まで stale の経路を残します。その ${secs(d.eorAfterMs)} 秒後の ${secs(safe.refreshedMs ?? 0)} 秒でもかまいません。だから ${secs(LONGEST_SAFE_MS)} 秒で戻るセッションでも何も失われません。`,
        },
        gapHigh: {
          en: `Too late: the Restart Time counts from the moment the session drops, and when it runs out R2 deletes the stale routes. A session back at ${secs(LONGEST_SAFE_MS + CP_STEP_MS)} s is late: R2 deletes them at ${secs(late.deletedMs ?? 0)} s and ${secs(late.lossMs)} s is lost. The longest that is still in time is the Restart Time itself, ${secs(LONGEST_SAFE_MS)} s.`,
          ja: `遅すぎます。Restart Time はセッションが切れた瞬間から数え、切れると R2 は stale の経路を消します。${secs(LONGEST_SAFE_MS + CP_STEP_MS)} 秒で戻るセッションは間に合わず、R2 は ${secs(late.deletedMs ?? 0)} 秒に経路を消して ${secs(late.lossMs)} 秒の断になります。間に合う最長は Restart Time そのもの、${secs(LONGEST_SAFE_MS)} 秒です。`,
        },
        gap: {
          en: `The term to leave out is End-of-RIB: the ${secs(d.restartTimeMs)} s Restart Time only has to cover the session coming back, not the routes being refreshed. A session back at ${secs(LONGEST_SAFE_MS)} s is in time even though End-of-RIB comes ${secs(d.eorAfterMs)} s later, at ${secs(safe.refreshedMs ?? 0)} s: once the session is up, R2 keeps the stale routes until End-of-RIB.`,
          ja: `外してよいのは End-of-RIB の項です。Restart Time ${secs(d.restartTimeMs)} 秒が間に合わせる必要があるのはセッションが戻ることだけで、経路の更新までではありません。セッションが ${secs(LONGEST_SAFE_MS)} 秒で戻れば、End-of-RIB がその ${secs(d.eorAfterMs)} 秒後の ${secs(safe.refreshedMs ?? 0)} 秒になっても間に合っています。セッションが戻れば、R2 は End-of-RIB まで stale の経路を残します。`,
        },
      },
    },
    {
      id: 'shortest-restart-time',
      goal: {
        en: `Set the session to come back after ${secs(SLOW_RESTART_MS)} s, then find the shortest “Restart Time (with GR)” with which GR loses no traffic.`,
        ja: `セッションが戻るまでを ${secs(SLOW_RESTART_MS)} 秒にしてから、GR で通信が失われない最短の「Restart Time（GR あり）」を見つけてください。`,
      },
      hint: {
        en: 'The Restart Time is a promise about one moment of the restart. Which one?',
        ja: 'Restart Time は、再起動のある瞬間についての約束です。どの瞬間でしょう。',
      },
      reached: shortestRt,
      why: {
        en: `A Restart Time of ${secs(tuning.restartTimeMs)} s covers a session that is back at ${secs(tuning.cpRestartMs)} s, so the stale routes last until End-of-RIB at ${secs(gr.refreshedMs ?? 0)} s. With ${secs(tuning.restartTimeMs - RT_STEP_MS)} s, R2 deletes them at ${secs(shorterRt.deletedMs ?? 0)} s and ${secs(shorterRt.lossMs)} s is lost. End-of-RIB may come later than the Restart Time: it only has to cover the session coming back.`,
        ja: `Restart Time ${secs(tuning.restartTimeMs)} 秒なら ${secs(tuning.cpRestartMs)} 秒で戻るセッションに間に合い、stale の経路は ${secs(gr.refreshedMs ?? 0)} 秒の End-of-RIB まで残ります。${secs(tuning.restartTimeMs - RT_STEP_MS)} 秒にすると R2 は ${secs(shorterRt.deletedMs ?? 0)} 秒に経路を消し、${secs(shorterRt.lossMs)} 秒の断になります。End-of-RIB は Restart Time より後でもかまいません。間に合えばよいのはセッションが戻ることだけです。`,
      },
      estimate: {
        unit: SECONDS,
        value: secs(SHORTEST_RT_MS),
        // Zero: it equals the restart's own length, which a correct reading gives exactly;
        // one slider step shorter already loses traffic.
        tolerance: 0,
        question: {
          en: `First, estimate: with the session back after ${secs(SLOW_RESTART_MS)} s, what is the shortest Restart Time, in seconds, with which GR loses no traffic? (The slider runs from ${secs(RT_STEP_MS)} to ${secs(RT_MAX_MS)} s in ${secs(RT_STEP_MS)} s steps.)`,
          ja: `まず予想：セッションが ${secs(SLOW_RESTART_MS)} 秒で戻るとき、GR で通信が失われない最短の Restart Time は何秒？（スライダーは ${secs(RT_STEP_MS)}〜${secs(RT_MAX_MS)} 秒、${secs(RT_STEP_MS)} 秒刻み）`,
        },
        gapLow: {
          en: `Too short: the Restart Time counts from the moment the session drops, and the session needs ${secs(SLOW_RESTART_MS)} s to come back. With ${secs(SHORTEST_RT_MS - RT_STEP_MS)} s, R2 deletes the stale routes at ${secs(tooTight.deletedMs ?? 0)} s, before the session is back, and ${secs(tooTight.lossMs)} s is lost.`,
          ja: `短すぎます。Restart Time はセッションが切れた瞬間から数え、セッションが戻るには ${secs(SLOW_RESTART_MS)} 秒かかります。${secs(SHORTEST_RT_MS - RT_STEP_MS)} 秒では、R2 はセッションが戻る前の ${secs(tooTight.deletedMs ?? 0)} 秒に stale の経路を消し、${secs(tooTight.lossMs)} 秒の断になります。`,
        },
        gapHigh: {
          en: `Longer than needed: End-of-RIB at ${secs(tight.refreshedMs ?? 0)} s does not have to fit in the Restart Time. It only has to cover the session coming back at ${secs(SLOW_RESTART_MS)} s; once the session is up, R2 keeps the stale routes until End-of-RIB. So ${secs(SHORTEST_RT_MS)} s is enough.`,
          ja: `必要より長い値です。${secs(tight.refreshedMs ?? 0)} 秒の End-of-RIB まで Restart Time に収める必要はありません。覆えばよいのは ${secs(SLOW_RESTART_MS)} 秒でセッションが戻るところまでで、戻れば R2 は End-of-RIB まで stale の経路を残します。だから ${secs(SHORTEST_RT_MS)} 秒で足ります。`,
        },
        gap: {
          en: `End-of-RIB is the term that need not fit: the session is back at ${secs(SLOW_RESTART_MS)} s and End-of-RIB follows at ${secs(tight.refreshedMs ?? 0)} s, but a Restart Time of ${secs(SHORTEST_RT_MS)} s is enough, because it only has to cover the session coming back. With ${secs(SHORTEST_RT_MS - RT_STEP_MS)} s, R2 deletes the stale routes at ${secs(tooTight.deletedMs ?? 0)} s and ${secs(tooTight.lossMs)} s is lost.`,
          ja: `間に合わせなくてよいのは End-of-RIB の項です。セッションは ${secs(SLOW_RESTART_MS)} 秒で戻り、End-of-RIB は ${secs(tight.refreshedMs ?? 0)} 秒に来ますが、Restart Time はセッションが戻るまでを覆えばよいので ${secs(SHORTEST_RT_MS)} 秒で足ります。${secs(SHORTEST_RT_MS - RT_STEP_MS)} 秒にすると R2 は ${secs(tooTight.deletedMs ?? 0)} 秒に stale の経路を消し、${secs(tooTight.lossMs)} 秒の断になります。`,
        },
      },
    },
    {
      id: 'saves-sixty',
      goal: {
        en: `With “Session back after” and “Restart Time (with GR)”, make GR lose some traffic, yet still lose exactly ${secs(SAVED_MS)} s less than without GR.`,
        ja: `「セッションが戻るまで」と「Restart Time（GR あり）」で、GR でも通信が失われるようにしつつ、GR なしより失われる時間がちょうど ${secs(SAVED_MS)} 秒短くなるようにしてください。`,
      },
      hint: {
        en: 'When the session is late, for how long does the helper keep forwarding on the stale routes?',
        ja: 'セッションが遅れたとき、ヘルパーは stale の経路でどれだけのあいだ転送を続けるでしょう。',
      },
      reached: savesSixty,
      why: {
        en: `Without GR, ${secs(noGr.lossMs)} s is lost, from the drop to End-of-RIB at ${secs(noGr.refreshedMs ?? 0)} s. With GR, the session is back at ${secs(tuning.cpRestartMs)} s, after the ${secs(tuning.restartTimeMs)} s Restart Time, so R2 forwards on the stale routes only until ${secs(gr.deletedMs ?? 0)} s and loses ${secs(gr.lossMs)} s. A late restart saves exactly the Restart Time: ${secs(saved)} s.`,
        ja: `GR なしでは、セッション断から ${secs(noGr.refreshedMs ?? 0)} 秒の End-of-RIB まで ${secs(noGr.lossMs)} 秒の断です。GR ありでは、セッションが戻るのは ${secs(tuning.cpRestartMs)} 秒で Restart Time ${secs(tuning.restartTimeMs)} 秒より後なので、R2 が stale の経路で転送するのは ${secs(gr.deletedMs ?? 0)} 秒までで、${secs(gr.lossMs)} 秒の断になります。遅れた再起動で GR が減らせるのは、ちょうど Restart Time の ${secs(saved)} 秒です。`,
      },
    },
  ];
}
