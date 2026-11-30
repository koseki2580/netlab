/**
 * The BFD lesson's challenges (REQ-449): goals reached with the lesson's own
 * BFD timers (interval and multiplier). Every `reached` and every number in
 * `why` comes from the detection model in bfd.ts, for a failure just after a
 * BFD packet (the worst case the lesson's tuner shows).
 */
import type { Challenge } from '../components/LessonChallenges';
import { PACKETS_PER_SECOND, RECONVERGE_MS, bfdDetector, outage } from './bfd';

/** The interval slider, ms. */
export const INTERVAL_RANGE_MS = { min: 50, max: 1000, step: 50 } as const;
/** The multiplier slider. */
export const MULTIPLIER_RANGE = { min: 2, max: 5 } as const;
/** The tuner's starting timers: 300 ms × 3. */
export const START_TIMERS: BfdTimers = { intervalMs: 300, multiplier: 3 };

/** The most packets the first challenge allows to be lost. */
const LOSS_LIMIT = 500;
/** The detection time the third challenge must stay within, ms. */
const DETECT_LIMIT_MS = 1000;

export interface BfdTimers {
  readonly intervalMs: number;
  readonly multiplier: number;
}

const worst = ({ intervalMs, multiplier }: BfdTimers) =>
  outage(bfdDetector(intervalMs, multiplier), 0);

/** The longest interval on the slider for which `holds` is true (REQ-450's reaching value). */
function longestInterval(holds: (intervalMs: number) => boolean): number {
  for (let ms = INTERVAL_RANGE_MS.max; ms > INTERVAL_RANGE_MS.min; ms -= INTERVAL_RANGE_MS.step) {
    if (holds(ms)) return ms;
  }
  return INTERVAL_RANGE_MS.min;
}

/** The interval that reaches the first challenge, by the model: 100 ms. */
export const LOSS_LIMIT_INTERVAL_MS = longestInterval(
  (intervalMs) =>
    worst({ intervalMs, multiplier: START_TIMERS.multiplier }).lostPackets <= LOSS_LIMIT,
);
/** The interval that reaches the third challenge, by the model: 200 ms. */
export const PATIENT_QUICK_INTERVAL_MS = longestInterval(
  (intervalMs) =>
    worst({ intervalMs, multiplier: MULTIPLIER_RANGE.max }).detectMs <= DETECT_LIMIT_MS,
);

/** The outage the loss limit allows, ms: 500 packets at 1000 a second. */
const LOSS_BUDGET_MS = (LOSS_LIMIT * 1000) / PACKETS_PER_SECOND;

export function bfdChallenges(timers: BfdTimers): Challenge[] {
  const mine = worst(timers);
  const slower: BfdTimers = { ...timers, intervalMs: timers.intervalMs + INTERVAL_RANGE_MS.step };
  const next = slower.intervalMs <= INTERVAL_RANGE_MS.max ? worst(slower) : null;
  const start = worst(START_TIMERS);
  const perSecond = Math.round(1000 / timers.intervalMs);

  // 1. Multiplier 3, at most 500 packets lost, with the longest interval.
  const longestUnderLoss =
    timers.multiplier === START_TIMERS.multiplier &&
    mine.lostPackets <= LOSS_LIMIT &&
    next !== null &&
    next.lostPackets > LOSS_LIMIT;

  // 2. The same detection as 300 ms × 3, with another multiplier.
  const sameDetection =
    timers.multiplier !== START_TIMERS.multiplier && mine.detectMs === start.detectMs;

  // 3. Multiplier 5, detected within 1 s, with the fewest BFD packets a second.
  const patientButQuick =
    timers.multiplier === MULTIPLIER_RANGE.max &&
    mine.detectMs <= DETECT_LIMIT_MS &&
    next !== null &&
    next.detectMs > DETECT_LIMIT_MS;

  return [
    {
      id: 'loss-limit',
      goal: {
        en: `Keeping the multiplier at ${START_TIMERS.multiplier}, lose no more than ${LOSS_LIMIT} packets with the longest interval you can.`,
        ja: `倍数を ${START_TIMERS.multiplier} のまま、失われるパケットを ${LOSS_LIMIT} 以下にしてください。送信間隔はできるだけ長くします。`,
      },
      hint: {
        en: 'Packets are lost from the failure until routes are recomputed. What is that time made of, and how many packets does one second cost here?',
        ja: '通信は、障害から経路を計算し直すまで失われます。その時間は何と何の合計でしょう。ここでは 1 秒で何パケット失われますか。',
      },
      reached: longestUnderLoss,
      why: {
        en: `${timers.intervalMs} ms × ${timers.multiplier} = ${mine.detectMs} ms to detect, plus ${RECONVERGE_MS} ms to recompute, is ${mine.outageMs} ms: ${mine.lostPackets} packets at ${PACKETS_PER_SECOND} a second.${next ? ` At ${slower.intervalMs} ms it would be ${next.lostPackets}.` : ''}`,
        ja: `${timers.intervalMs} ms × ${timers.multiplier} = ${mine.detectMs} ms で検出し、計算し直しに ${RECONVERGE_MS} ms かかるので、断は ${mine.outageMs} ms です。毎秒 ${PACKETS_PER_SECOND} パケットなら ${mine.lostPackets} パケットです。${next ? `${slower.intervalMs} ms にすると ${next.lostPackets} パケットになります。` : ''}`,
      },
      // Tolerance 0: first principles give exactly (500 − 200) / 3 = 100 ms, and
      // the naive estimate that forgets the 200 ms recompute (500 / 3 ≈ 167, so
      // 150) is only one 50 ms step away, so a step of slack would hide it.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: LOSS_LIMIT_INTERVAL_MS,
        tolerance: 0,
        question: {
          en: `First, estimate: with multiplier ${START_TIMERS.multiplier}, what is the longest interval, in ms, that loses no more than ${LOSS_LIMIT} packets? (The slider runs from ${INTERVAL_RANGE_MS.min} to ${INTERVAL_RANGE_MS.max} ms in ${INTERVAL_RANGE_MS.step} ms steps.)`,
          ja: `まず予想：倍数 ${START_TIMERS.multiplier} のまま、失われるパケットを ${LOSS_LIMIT} 以下にできる最も長い送信間隔は何 ms？（スライダーは ${INTERVAL_RANGE_MS.min}〜${INTERVAL_RANGE_MS.max} ms、${INTERVAL_RANGE_MS.step} ms 刻み）`,
        },
        gapLow: {
          en: `Shorter than needed: ${LOSS_LIMIT_INTERVAL_MS} ms × ${START_TIMERS.multiplier} = ${worst({ intervalMs: LOSS_LIMIT_INTERVAL_MS, multiplier: START_TIMERS.multiplier }).detectMs} ms to detect plus ${RECONVERGE_MS} ms to recompute is ${LOSS_BUDGET_MS} ms, exactly ${LOSS_LIMIT} packets, and the goal allows "no more than" ${LOSS_LIMIT}. A shorter interval also stays within the limit, but the goal asks for the longest.`,
          ja: `必要より短い値です。${LOSS_LIMIT_INTERVAL_MS} ms × ${START_TIMERS.multiplier} = ${worst({ intervalMs: LOSS_LIMIT_INTERVAL_MS, multiplier: START_TIMERS.multiplier }).detectMs} ms で検出し、計算し直しの ${RECONVERGE_MS} ms を足すと ${LOSS_BUDGET_MS} ms、ちょうど ${LOSS_LIMIT} パケットで、目標は「${LOSS_LIMIT} 以下」です。それより短い間隔でも制限には収まりますが、目標は最も長い間隔です。`,
        },
        gapHigh: {
          en: `Too long: the ${LOSS_LIMIT} packets pay for the whole outage, not only detection. At ${PACKETS_PER_SECOND} a second they last ${LOSS_BUDGET_MS} ms, and recomputing routes takes ${RECONVERGE_MS} ms of that, so only ${LOSS_BUDGET_MS - RECONVERGE_MS} ms are left for ${START_TIMERS.multiplier} intervals: ${LOSS_LIMIT_INTERVAL_MS} ms each. Forgetting the ${RECONVERGE_MS} ms gives ${LOSS_BUDGET_MS} / ${START_TIMERS.multiplier} ≈ ${Math.round(LOSS_BUDGET_MS / START_TIMERS.multiplier)} ms.`,
          ja: `長すぎます。${LOSS_LIMIT} パケットは、検出だけでなく断の全体で失われます。毎秒 ${PACKETS_PER_SECOND} パケットなら ${LOSS_BUDGET_MS} ms 分で、そのうち ${RECONVERGE_MS} ms は経路の計算し直しに使われるので、${START_TIMERS.multiplier} 回分の間隔に残るのは ${LOSS_BUDGET_MS - RECONVERGE_MS} ms、1 回は ${LOSS_LIMIT_INTERVAL_MS} ms です。${RECONVERGE_MS} ms を忘れると ${LOSS_BUDGET_MS} / ${START_TIMERS.multiplier} ≈ ${Math.round(LOSS_BUDGET_MS / START_TIMERS.multiplier)} ms になってしまいます。`,
        },
        gap: {
          en: `The ${LOSS_LIMIT} packets pay for the whole outage, not only detection: at ${PACKETS_PER_SECOND} a second they last ${LOSS_BUDGET_MS} ms, and recomputing routes takes ${RECONVERGE_MS} ms of that. Only ${LOSS_BUDGET_MS - RECONVERGE_MS} ms are left for ${START_TIMERS.multiplier} intervals: ${LOSS_LIMIT_INTERVAL_MS} ms each.`,
          ja: `${LOSS_LIMIT} パケットは、検出だけでなく断の全体で失われます。毎秒 ${PACKETS_PER_SECOND} パケットなら ${LOSS_BUDGET_MS} ms 分で、そのうち ${RECONVERGE_MS} ms は経路の計算し直しに使われます。${START_TIMERS.multiplier} 回分の間隔に残るのは ${LOSS_BUDGET_MS - RECONVERGE_MS} ms だけなので、1 回は ${LOSS_LIMIT_INTERVAL_MS} ms です。`,
        },
      },
    },
    {
      id: 'same-detection',
      goal: {
        en: `Detect the failure exactly as fast as ${START_TIMERS.intervalMs} ms × ${START_TIMERS.multiplier} (${start.detectMs} ms), but with a different multiplier.`,
        ja: `${START_TIMERS.intervalMs} ms × ${START_TIMERS.multiplier} と同じ速さ（${start.detectMs} ms）で障害に気づくようにしてください。ただし倍数は変えます。`,
      },
      hint: {
        en: 'Detection is the interval times the multiplier. Which other pair gives the same product?',
        ja: '検出時間は「送信間隔 × 倍数」です。同じ積になる別の組はどれでしょう。',
      },
      reached: sameDetection,
      why: {
        en: `${timers.intervalMs} ms × ${timers.multiplier} is also ${mine.detectMs} ms, so the outage is the same. The difference is tolerance: the neighbour is declared down after ${timers.multiplier} missed packets in a row instead of ${START_TIMERS.multiplier}, sending ${perSecond} packets a second.`,
        ja: `${timers.intervalMs} ms × ${timers.multiplier} も ${mine.detectMs} ms なので、断の長さは同じです。違うのは許せる取りこぼしの数で、${START_TIMERS.multiplier} 回ではなく ${timers.multiplier} 回続けて届かないとネイバーを止まったと判断します。送るのは毎秒 ${perSecond} パケットです。`,
      },
    },
    {
      id: 'patient-quick',
      goal: {
        en: `With multiplier ${MULTIPLIER_RANGE.max} (tolerant of busy moments), still detect within ${DETECT_LIMIT_MS / 1000} second, sending as few BFD packets as possible.`,
        ja: `倍数 ${MULTIPLIER_RANGE.max}（忙しいときの取りこぼしに強い設定）のまま、${DETECT_LIMIT_MS / 1000} 秒以内に気づくようにしてください。BFD のパケットはできるだけ少なくします。`,
      },
      hint: {
        en: `How long may one interval be, if ${MULTIPLIER_RANGE.max} of them must fit in the limit?`,
        ja: `${MULTIPLIER_RANGE.max} 回分の間隔が制限に収まるなら、1 回の間隔はどこまで長くできますか。`,
      },
      reached: patientButQuick,
      why: {
        en: `${timers.intervalMs} ms × ${timers.multiplier} = ${mine.detectMs} ms, with ${perSecond} BFD packets a second.${next ? ` At ${slower.intervalMs} ms detection takes ${next.detectMs} ms${next.detectMs > DETECT_LIMIT_MS ? ', over the limit' : ''}.` : ''}`,
        ja: `${timers.intervalMs} ms × ${timers.multiplier} = ${mine.detectMs} ms で、BFD は毎秒 ${perSecond} パケットです。${next ? `${slower.intervalMs} ms にすると検出に ${next.detectMs} ms ${next.detectMs > DETECT_LIMIT_MS ? 'かかり、制限を超えます' : 'です'}。` : ''}`,
      },
      // Tolerance 0: 1000 / 5 = 200 ms is exact, and the next step (250 ms)
      // already misses the limit, so being one step off is the wrong answer.
      estimate: {
        unit: { en: 'ms', ja: 'ms' },
        value: PATIENT_QUICK_INTERVAL_MS,
        tolerance: 0,
        question: {
          en: `First, estimate: with multiplier ${MULTIPLIER_RANGE.max}, what is the longest interval, in ms, that still detects the failure within ${DETECT_LIMIT_MS / 1000} s? (The slider runs from ${INTERVAL_RANGE_MS.min} to ${INTERVAL_RANGE_MS.max} ms in ${INTERVAL_RANGE_MS.step} ms steps.)`,
          ja: `まず予想：倍数 ${MULTIPLIER_RANGE.max} で、${DETECT_LIMIT_MS / 1000} 秒以内に気づける最も長い送信間隔は何 ms？（スライダーは ${INTERVAL_RANGE_MS.min}〜${INTERVAL_RANGE_MS.max} ms、${INTERVAL_RANGE_MS.step} ms 刻み）`,
        },
        gapLow: {
          en: `Shorter than needed: ${MULTIPLIER_RANGE.max} × ${PATIENT_QUICK_INTERVAL_MS} ms is exactly ${DETECT_LIMIT_MS} ms, which is within the limit. A shorter interval detects sooner but sends more BFD packets (${Math.round(1000 / PATIENT_QUICK_INTERVAL_MS)} a second at ${PATIENT_QUICK_INTERVAL_MS} ms), and the goal asks for as few as possible.`,
          ja: `必要より短い値です。${MULTIPLIER_RANGE.max} × ${PATIENT_QUICK_INTERVAL_MS} ms はちょうど ${DETECT_LIMIT_MS} ms で、制限の内側です。それより短い間隔は早く気づけますが、BFD のパケットが増えます（${PATIENT_QUICK_INTERVAL_MS} ms なら毎秒 ${Math.round(1000 / PATIENT_QUICK_INTERVAL_MS)} パケット）。目標はできるだけ少なくすることです。`,
        },
        gap: {
          en: `A failure just after a BFD packet waits the full ${MULTIPLIER_RANGE.max} intervals before the neighbour is declared down, so all ${MULTIPLIER_RANGE.max} must fit in ${DETECT_LIMIT_MS} ms: ${MULTIPLIER_RANGE.max} × ${PATIENT_QUICK_INTERVAL_MS} ms = ${worst({ intervalMs: PATIENT_QUICK_INTERVAL_MS, multiplier: MULTIPLIER_RANGE.max }).detectMs} ms. One step longer, ${PATIENT_QUICK_INTERVAL_MS + INTERVAL_RANGE_MS.step} ms, takes ${worst({ intervalMs: PATIENT_QUICK_INTERVAL_MS + INTERVAL_RANGE_MS.step, multiplier: MULTIPLIER_RANGE.max }).detectMs} ms.`,
          ja: `BFD パケットの直後に障害が起きると、ネイバーを止まったと判断するまで丸ごと ${MULTIPLIER_RANGE.max} 回分の間隔を待ちます。そのため ${MULTIPLIER_RANGE.max} 回分が ${DETECT_LIMIT_MS} ms に収まる必要があり、${MULTIPLIER_RANGE.max} × ${PATIENT_QUICK_INTERVAL_MS} ms = ${worst({ intervalMs: PATIENT_QUICK_INTERVAL_MS, multiplier: MULTIPLIER_RANGE.max }).detectMs} ms です。1 段長い ${PATIENT_QUICK_INTERVAL_MS + INTERVAL_RANGE_MS.step} ms では ${worst({ intervalMs: PATIENT_QUICK_INTERVAL_MS + INTERVAL_RANGE_MS.step, multiplier: MULTIPLIER_RANGE.max }).detectMs} ms かかります。`,
        },
      },
    },
  ];
}
