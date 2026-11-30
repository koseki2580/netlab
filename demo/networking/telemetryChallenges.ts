/**
 * The streaming-telemetry lesson's challenges (REQ-449): goals reached with the
 * SAMPLE interval control. Every `reached` and every number in `why` comes from
 * the counter model in telemetry.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import { BURST, OUTAGE, loadAt, peak, readings } from './telemetry';

/** The SAMPLE intervals the lesson offers, s; each divides the ten minutes. */
export const SAMPLE_CHOICES = [5, 10, 20, 30, 60, 120, 300] as const;

const lowest = (interval: number) => Math.min(...readings(interval).map((r) => r.utilPct));
const clock = (at: number) => `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;

/** The longest offered interval for which `holds` is true. */
function longest(holds: (interval: number) => boolean): number {
  return [...SAMPLE_CHOICES].reverse().find(holds) ?? SAMPLE_CHOICES[0];
}

/** The next longer offered interval, or the same at the end. */
function nextLonger(interval: number): number {
  return SAMPLE_CHOICES.find((choice) => choice > interval) ?? interval;
}

// 1. The longest interval whose graph still shows the burst above half the link.
const burstSeen = (interval: number) => peak(readings(interval)) >= 50;
// 2. The longest interval at which some reading still shows the outage as 0 %.
const outageSeen = (interval: number) => lowest(interval) === 0;

/** The intervals that reach each challenge, by the model (REQ-450): 30 s and 20 s. */
export const BURST_INTERVAL_S = longest(burstSeen);
export const OUTAGE_INTERVAL_S = longest(outageSeen);

/** The link's load outside the burst and the outage, %. */
const BASELINE_PCT = loadAt(0) * 100;
const burstReading = readings(BURST_INTERVAL_S).find(
  (r) => r.utilPct === peak(readings(BURST_INTERVAL_S)),
)!;
const zeroAt = readings(OUTAGE_INTERVAL_S).find((r) => r.utilPct === 0)!.at;

export function telemetryChallenges(sampleS: number): Challenge[] {
  const series = readings(sampleS);
  const next = nextLonger(sampleS);
  const peakReading = series.find((r) => r.utilPct === peak(series));
  const zeroReading = series.find((r) => r.utilPct === 0);

  return [
    {
      id: 'burst-over-half',
      goal: {
        en: 'Find the longest SAMPLE interval whose graph still shows the burst above 50 %.',
        ja: 'バーストが 50 % を超えて見える、いちばん長い SAMPLE の間隔を見つけてください。',
      },
      hint: {
        en: `A reading is the average over its interval. How much of the interval is the ${BURST.to - BURST.from}-second burst, and where does the interval start?`,
        ja: `1 つの値はその間隔の平均です。${BURST.to - BURST.from} 秒のバーストが間隔のどれだけを占めるか、そして間隔がどこから始まるかを考えてみてください。`,
      },
      reached: burstSeen(sampleS) && sampleS === longest(burstSeen),
      why: {
        en: `Every ${sampleS} seconds, the reading ending ${clock(peakReading?.at ?? 0)} covers ${clock((peakReading?.at ?? 0) - sampleS)}–${clock(peakReading?.at ?? 0)}, which holds the burst at 100 % for most of it: ${peak(series)} %. Every ${next} seconds the burst is diluted to ${peak(readings(next))} %. Note that alignment matters too: every 20 seconds the burst straddles two readings, so it peaks lower, at ${peak(readings(20))} %.`,
        ja: `${sampleS} 秒ごとだと、${clock(peakReading?.at ?? 0)} の値は ${clock((peakReading?.at ?? 0) - sampleS)}〜${clock(peakReading?.at ?? 0)} の平均で、その大半が 100 % のバーストなので ${peak(series)} % になります。${next} 秒ごとにすると、バーストは薄まって ${peak(readings(next))} % です。区切りの位置も効きます。20 秒ごとだとバーストが 2 つの値にまたがるので、最高値は ${peak(readings(20))} % にとどまります。`,
      },
      // Tolerance 18 s: ignoring alignment, a 20 s burst at 100 % over a 15 %
      // baseline stays above 50 % up to (20 − 0.15 × 20) / (0.5 − 0.15) ≈ 48 s,
      // so any estimate from 30 s to 48 s uses the right mechanism; 60 s is past it.
      estimate: {
        unit: { en: 's', ja: '秒' },
        value: BURST_INTERVAL_S,
        tolerance: 18,
        question: {
          en: 'First, estimate: the longest SAMPLE interval whose graph still shows the burst above 50 %, in seconds?',
          ja: 'まず予想：バーストが 50 % を超えて見える、いちばん長い SAMPLE の間隔は何秒？',
        },
        gapLow: {
          en: `A short interval shows the burst, but the goal is the longest one, and averaging dilutes the burst less than it seems: outside it the link still carries ${BASELINE_PCT} %. Every ${BURST_INTERVAL_S} s, the reading ${clock(burstReading.at - BURST_INTERVAL_S)}–${clock(burstReading.at)} holds the ${BURST.to - BURST.from} s burst plus ${BURST_INTERVAL_S - (BURST.to - BURST.from)} s at ${BASELINE_PCT} %: ${burstReading.utilPct} %, still above 50 %.`,
          ja: `短い間隔ならバーストは見えますが、求めているのはいちばん長い間隔です。平均しても思ったほどは薄まりません。バースト以外のときも回線は ${BASELINE_PCT} % 使われているからです。${BURST_INTERVAL_S} 秒ごとだと、${clock(burstReading.at - BURST_INTERVAL_S)}〜${clock(burstReading.at)} の値は ${BURST.to - BURST.from} 秒のバーストと ${BURST_INTERVAL_S - (BURST.to - BURST.from)} 秒分の ${BASELINE_PCT} % の平均で ${burstReading.utilPct} % になり、まだ 50 % を超えています。`,
        },
        gapHigh: {
          en: `A reading averages its whole interval: the longer it is, the more of it lies outside the ${BURST.to - BURST.from} s burst, at ${BASELINE_PCT} %. Every ${nextLonger(BURST_INTERVAL_S)} s the burst is diluted to ${peak(readings(nextLonger(BURST_INTERVAL_S)))} %, under 50 %; every ${BURST_INTERVAL_S} s it still reads ${burstReading.utilPct} %.`,
          ja: `1 つの値は間隔全体の平均なので、間隔が長いほど ${BURST.to - BURST.from} 秒のバーストの外（${BASELINE_PCT} %）の部分が増えます。${nextLonger(BURST_INTERVAL_S)} 秒ごとにするとバーストは ${peak(readings(nextLonger(BURST_INTERVAL_S)))} % まで薄まって 50 % を下回り、${BURST_INTERVAL_S} 秒ごとならまだ ${burstReading.utilPct} % です。`,
        },
        gap: {
          en: `A reading averages its whole interval, and outside the burst the link is not idle: it carries ${BASELINE_PCT} %. Every ${BURST_INTERVAL_S} s, the reading ${clock(burstReading.at - BURST_INTERVAL_S)}–${clock(burstReading.at)} holds the ${BURST.to - BURST.from} s burst plus ${BURST_INTERVAL_S - (BURST.to - BURST.from)} s at ${BASELINE_PCT} %: ${burstReading.utilPct} %. Every ${nextLonger(BURST_INTERVAL_S)} s the burst is diluted to ${peak(readings(nextLonger(BURST_INTERVAL_S)))} %.`,
          ja: `1 つの値は間隔全体の平均で、バースト以外のときも回線は空ではなく ${BASELINE_PCT} % 使われています。${BURST_INTERVAL_S} 秒ごとだと、${clock(burstReading.at - BURST_INTERVAL_S)}〜${clock(burstReading.at)} の値は ${BURST.to - BURST.from} 秒のバーストと ${BURST_INTERVAL_S - (BURST.to - BURST.from)} 秒分の ${BASELINE_PCT} % の平均で ${burstReading.utilPct} % です。${nextLonger(BURST_INTERVAL_S)} 秒ごとにすると、バーストは ${peak(readings(nextLonger(BURST_INTERVAL_S)))} % まで薄まります。`,
        },
      },
    },
    {
      id: 'outage-at-zero',
      goal: {
        en: `Find the longest SAMPLE interval at which a reading still drops to 0 % during the ${OUTAGE.to - OUTAGE.from}-second outage.`,
        ja: `${OUTAGE.to - OUTAGE.from} 秒間の障害のあいだ、値が 0 % まで落ちて見える、いちばん長い SAMPLE の間隔を見つけてください。`,
      },
      hint: {
        en: `The outage runs from ${clock(OUTAGE.from)} to ${clock(OUTAGE.to)}. For a reading to be 0 %, its whole interval must fall inside it.`,
        ja: `障害は ${clock(OUTAGE.from)} から ${clock(OUTAGE.to)} までです。値が 0 % になるには、その間隔がまるごと障害の中に入っていなければなりません。`,
      },
      reached: outageSeen(sampleS) && sampleS === longest(outageSeen),
      why: {
        en: `Every ${sampleS} seconds, the reading for ${clock((zeroReading?.at ?? 0) - sampleS)}–${clock(zeroReading?.at ?? 0)} lies wholly inside the outage, so the counter did not move: 0 %. Every ${next} seconds each reading straddles an edge of the outage, and the lowest one is ${lowest(next)} %.`,
        ja: `${sampleS} 秒ごとだと、${clock((zeroReading?.at ?? 0) - sampleS)}〜${clock(zeroReading?.at ?? 0)} の値はまるごと障害の中にあり、カウンタが進まないので 0 % です。${next} 秒ごとにすると、どの値も障害の端をまたぎ、最低でも ${lowest(next)} % になります。`,
      },
      // Tolerance 0: the neighbouring offered intervals are 10 s and 30 s, and
      // 30 s (the outage's own length) is exactly the estimate that forgets alignment.
      estimate: {
        unit: { en: 's', ja: '秒' },
        value: OUTAGE_INTERVAL_S,
        tolerance: 0,
        question: {
          en: `First, estimate: the longest SAMPLE interval at which a reading still drops to 0 % during the ${OUTAGE.to - OUTAGE.from} s outage, in seconds?`,
          ja: `まず予想：${OUTAGE.to - OUTAGE.from} 秒間の障害のあいだ、値が 0 % まで落ちて見える、いちばん長い SAMPLE の間隔は何秒？`,
        },
        gapLow: {
          en: `A shorter interval reads 0 % too, but the goal is the longest one. Every ${OUTAGE_INTERVAL_S} s the reading ${clock(zeroAt - OUTAGE_INTERVAL_S)}–${clock(zeroAt)} still lies wholly inside the outage (${clock(OUTAGE.from)}–${clock(OUTAGE.to)}): 0 %.`,
          ja: `もっと短い間隔でも 0 % になりますが、求めているのはいちばん長い間隔です。${OUTAGE_INTERVAL_S} 秒ごとでも、${clock(zeroAt - OUTAGE_INTERVAL_S)}〜${clock(zeroAt)} の値はまるごと障害（${clock(OUTAGE.from)}〜${clock(OUTAGE.to)}）の中に入り、0 % になります。`,
        },
        gapHigh: {
          en: `Readings fall on multiples of the interval, counted from 0:00, so an interval as long as the outage reads 0 % only if one starts exactly at ${clock(OUTAGE.from)}. Every ${nextLonger(OUTAGE_INTERVAL_S)} s each reading straddles an edge of the outage, and the lowest is ${lowest(nextLonger(OUTAGE_INTERVAL_S))} %; every ${OUTAGE_INTERVAL_S} s the reading ${clock(zeroAt - OUTAGE_INTERVAL_S)}–${clock(zeroAt)} lies wholly inside it: 0 %.`,
          ja: `値の区切りは 0:00 から数えた間隔の倍数に来ます。そのため障害と同じ長さの間隔では、区切りがちょうど ${clock(OUTAGE.from)} に来ない限り 0 % になりません。${nextLonger(OUTAGE_INTERVAL_S)} 秒ごとだとどの値も障害の端をまたぎ、最低でも ${lowest(nextLonger(OUTAGE_INTERVAL_S))} % です。${OUTAGE_INTERVAL_S} 秒ごとなら、${clock(zeroAt - OUTAGE_INTERVAL_S)}〜${clock(zeroAt)} の値がまるごと障害の中に入り、0 % になります。`,
        },
        gap: {
          en: `Readings fall on multiples of the interval, counted from 0:00, so an interval as long as the outage only reads 0 % if it starts exactly at ${clock(OUTAGE.from)}. Every ${nextLonger(OUTAGE_INTERVAL_S)} s each reading straddles an edge of the outage, and the lowest is ${lowest(nextLonger(OUTAGE_INTERVAL_S))} %; every ${OUTAGE_INTERVAL_S} s the reading ${clock(zeroAt - OUTAGE_INTERVAL_S)}–${clock(zeroAt)} lies wholly inside it: 0 %.`,
          ja: `値の区切りは 0:00 から数えた間隔の倍数に来ます。そのため障害と同じ長さの間隔では、ちょうど ${clock(OUTAGE.from)} から始まらない限り 0 % になりません。${nextLonger(OUTAGE_INTERVAL_S)} 秒ごとだとどの値も障害の端をまたぎ、最低でも ${lowest(nextLonger(OUTAGE_INTERVAL_S))} % です。${OUTAGE_INTERVAL_S} 秒ごとなら、${clock(zeroAt - OUTAGE_INTERVAL_S)}〜${clock(zeroAt)} の値がまるごと障害の中に入り、0 % になります。`,
        },
      },
    },
  ];
}
