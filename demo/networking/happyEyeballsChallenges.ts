/**
 * The Happy Eyeballs lesson's challenges (REQ-449): goals reached with the
 * Connection Attempt Delay slider. Every `reached` and every number in `why`
 * comes from the race model in happyEyeballs.ts.
 */
import type { Challenge } from '../components/LessonChallenges';
import { ATTEMPT_DELAY_MS, RTT, happyEyeballs } from './happyEyeballs';

/** The Connection Attempt Delay slider, ms. */
export const DELAY_RANGE_MS = { min: 10, max: 500, step: 10 } as const;
/** How soon the second challenge wants the broken-IPv6 browser connected, ms. */
const CONNECT_LIMIT_MS = 100;

/** The delays on the slider, shortest first. */
const DELAYS: readonly number[] = Array.from(
  { length: (DELAY_RANGE_MS.max - DELAY_RANGE_MS.min) / DELAY_RANGE_MS.step + 1 },
  (_, i) => DELAY_RANGE_MS.min + i * DELAY_RANGE_MS.step,
);
// The values the goals ask for, found by the race model across the slider.
/** The shortest delay at which the slow IPv6 path still wins (270 ms). */
const KEEP_V6_MS = DELAYS.find((d) => happyEyeballs('v6-slow', d).family === 'IPv6')!;
/** The longest delay that connects past a broken IPv6 path within the limit (70 ms). */
const PAST_BROKEN_MS = [...DELAYS]
  .reverse()
  .find((d) => happyEyeballs('v6-broken', d).connectedMs <= CONNECT_LIMIT_MS)!;
const MS = { en: 'ms', ja: 'ms' } as const;

export function happyEyeballsChallenges(delayMs: number): Challenge[] {
  const step = DELAY_RANGE_MS.step;
  const slow = happyEyeballs('v6-slow', delayMs);
  const slowShorter = happyEyeballs('v6-slow', delayMs - step);
  const broken = happyEyeballs('v6-broken', delayMs);
  const brokenLonger = happyEyeballs('v6-broken', delayMs + step);
  const v6Slow = RTT['v6-slow'].v6 ?? 0;
  const v4 = RTT['v6-slow'].v4;

  // 1. The shortest delay at which the slow IPv6 path (300 ms) still wins.
  const keepSlowV6 =
    slow.family === 'IPv6' && delayMs - step >= DELAY_RANGE_MS.min && slowShorter.family === 'IPv4';

  // 2. The longest delay that still connects past a broken IPv6 path within 100 ms.
  const quickPastBroken =
    broken.connectedMs <= CONNECT_LIMIT_MS &&
    delayMs + step <= DELAY_RANGE_MS.max &&
    brokenLonger.connectedMs > CONNECT_LIMIT_MS;

  return [
    {
      id: 'keep-slow-v6',
      goal: {
        en: `When IPv6 is slow (${v6Slow} ms) it loses at the recommended ${ATTEMPT_DELAY_MS} ms. Find the shortest delay, to ${step} ms, at which it still connects over IPv6.`,
        ja: `IPv6 が遅い（${v6Slow} ms）と、推奨の ${ATTEMPT_DELAY_MS} ms では IPv4 に負けます。それでも IPv6 でつながる最短の待ち時間を ${step} ms 単位で見つけてください。`,
      },
      hint: {
        en: 'IPv4 starts only after the delay, and then needs its own round trip. When is IPv4 up, compared with IPv6?',
        ja: 'IPv4 は待ち時間のあとに始まり、そこから自分の往復時間がかかります。IPv4 がつながるのは、IPv6 と比べていつでしょう。',
      },
      reached: keepSlowV6,
      why: {
        en: `With a ${delayMs} ms delay, IPv4 would be up only at ${delayMs} + ${v4} = ${delayMs + v4} ms, no sooner than IPv6 at ${slow.connectedMs} ms, so IPv6 wins. At ${delayMs - step} ms IPv4 connects first, at ${slowShorter.connectedMs} ms.`,
        ja: `待ち時間が ${delayMs} ms なら、IPv4 がつながるのは ${delayMs} + ${v4} = ${delayMs + v4} ms で、IPv6 の ${slow.connectedMs} ms より早くはないので IPv6 が勝ちます。${delayMs - step} ms では IPv4 が ${slowShorter.connectedMs} ms で先につながります。`,
      },
      estimate: {
        unit: MS,
        value: KEEP_V6_MS,
        // One slider step: the delay moves in 10 ms steps.
        tolerance: DELAY_RANGE_MS.step,
        question: {
          en: `First, estimate: with IPv6 slow (${v6Slow} ms), what is the shortest delay, in ms, at which it still connects over IPv6? (The slider runs from ${DELAY_RANGE_MS.min} to ${DELAY_RANGE_MS.max} ms in ${step} ms steps.)`,
          ja: `まず予想：IPv6 が遅い（${v6Slow} ms）とき、それでも IPv6 でつながる最短の待ち時間は何 ms？（スライダーは ${DELAY_RANGE_MS.min}〜${DELAY_RANGE_MS.max} ms、${step} ms 刻み）`,
        },
        gapLow: {
          en: `Too short: IPv4 starts when the delay ends and is up one ${v4} ms round trip later, so a delay under ${KEEP_V6_MS} ms lets IPv4 in before IPv6’s ${v6Slow} ms: at ${KEEP_V6_MS - 2 * step} ms IPv4 is up at ${KEEP_V6_MS - 2 * step + v4} ms. The shortest delay that keeps IPv6 is ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms (a tie goes to IPv6).`,
          ja: `短すぎます。IPv4 は待ち時間が終わってから始まり、往復 ${v4} ms 後につながるので、${KEEP_V6_MS} ms より短いと IPv6 の ${v6Slow} ms より先に IPv4 がつながります。たとえば ${KEEP_V6_MS - 2 * step} ms なら IPv4 は ${KEEP_V6_MS - 2 * step + v4} ms です。IPv6 が勝つ最短の待ち時間は ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms です（同時なら IPv6 です）。`,
        },
        gapHigh: {
          en: `Longer than needed: IPv6 need not answer within the delay. IPv4 starts only when the delay ends and then needs its own ${v4} ms round trip, so IPv6 wins whenever it is up by delay + ${v4} ms. The delay can be as short as ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms.`,
          ja: `必要より長い値です。IPv6 が待ち時間のうちに答える必要はありません。IPv4 は待ち時間が終わってから始まり、そこから自分の往復 ${v4} ms がかかるので、待ち時間 + ${v4} ms までに IPv6 がつながれば IPv6 が勝ちます。待ち時間は ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms まで短くできます。`,
        },
        gap: {
          en: `IPv6 need not answer within the delay: IPv4 starts only when the delay ends and then needs its own ${v4} ms round trip, so IPv6 wins whenever it is up by delay + ${v4} ms. The delay can be as short as ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms (a tie goes to IPv6).`,
          ja: `IPv6 が待ち時間のうちに答える必要はありません。IPv4 は待ち時間が終わってから始まり、そこから自分の往復 ${v4} ms がかかるので、待ち時間 + ${v4} ms までに IPv6 がつながれば IPv6 が勝ちます。待ち時間は ${v6Slow} − ${v4} = ${KEEP_V6_MS} ms まで短くできます（同時なら IPv6 です）。`,
        },
      },
    },
    {
      id: 'quick-past-broken',
      goal: {
        en: `With IPv6 silently broken, connect within ${CONNECT_LIMIT_MS} ms, using the longest delay that does it.`,
        ja: `IPv6 が黙って届かないとき、${CONNECT_LIMIT_MS} ms 以内につながるようにしてください。そのうえで、待ち時間はできるだけ長くします。`,
      },
      hint: {
        en: 'When IPv6 never answers, what is the whole time to connect made of?',
        ja: 'IPv6 がまったく答えないとき、つながるまでの時間は何と何の合計でしょう。',
      },
      reached: quickPastBroken,
      why: {
        en: `A dead IPv6 path makes the delay pure waiting: ${delayMs} ms + IPv4's ${RTT['v6-broken'].v4} ms round trip = ${broken.connectedMs} ms (${delayMs + step} ms would give ${brokenLonger.connectedMs} ms). The cost of a short delay: the ${v6Slow} ms IPv6 path now loses to IPv4 (${slow.family}, ${slow.connectedMs} ms), the trade-off behind RFC 8305's recommended ${ATTEMPT_DELAY_MS} ms.`,
        ja: `IPv6 の経路が止まっていると、待ち時間はただの待ちになります。${delayMs} ms + IPv4 の往復 ${RTT['v6-broken'].v4} ms = ${broken.connectedMs} ms です（${delayMs + step} ms なら ${brokenLonger.connectedMs} ms）。短い待ち時間の代償として、${v6Slow} ms の IPv6 は IPv4 に負けます（${slow.family}、${slow.connectedMs} ms）。RFC 8305 が推奨する ${ATTEMPT_DELAY_MS} ms は、この釣り合いから来ています。`,
      },
      estimate: {
        unit: MS,
        value: PAST_BROKEN_MS,
        tolerance: DELAY_RANGE_MS.step,
        question: {
          en: `First, estimate: with IPv6 silently broken, what is the longest delay, in ms, that still connects within ${CONNECT_LIMIT_MS} ms? (The slider runs from ${DELAY_RANGE_MS.min} to ${DELAY_RANGE_MS.max} ms in ${step} ms steps.)`,
          ja: `まず予想：IPv6 が黙って届かないとき、${CONNECT_LIMIT_MS} ms 以内につながる最長の待ち時間は何 ms？（スライダーは ${DELAY_RANGE_MS.min}〜${DELAY_RANGE_MS.max} ms、${step} ms 刻み）`,
        },
        gapLow: {
          en: `Shorter than needed: ${PAST_BROKEN_MS} ms + IPv4’s ${RTT['v6-broken'].v4} ms round trip is exactly ${CONNECT_LIMIT_MS} ms, which is within the limit. A shorter delay connects sooner here, but makes a slow IPv6 path lose to IPv4 more often, and the goal asks for the longest.`,
          ja: `必要より短い値です。${PAST_BROKEN_MS} ms + IPv4 の往復 ${RTT['v6-broken'].v4} ms はちょうど ${CONNECT_LIMIT_MS} ms で、制限の内側です。もっと短くするとここでは早くつながりますが、遅い IPv6 が IPv4 に負けやすくなります。目標は最も長い待ち時間です。`,
        },
        gapHigh: {
          en: `Too long: the delay is not the whole wait. After it, IPv4 still needs its ${RTT['v6-broken'].v4} ms round trip, so the delay can be at most ${CONNECT_LIMIT_MS} − ${RTT['v6-broken'].v4} = ${PAST_BROKEN_MS} ms.`,
          ja: `長すぎます。待ち時間だけが待ちではありません。そのあと IPv4 の往復 ${RTT['v6-broken'].v4} ms がかかるので、待ち時間は最大で ${CONNECT_LIMIT_MS} − ${RTT['v6-broken'].v4} = ${PAST_BROKEN_MS} ms です。`,
        },
        gap: {
          en: `The delay is not the whole wait: after it, IPv4 still needs its ${RTT['v6-broken'].v4} ms round trip, so the delay can be at most ${CONNECT_LIMIT_MS} − ${RTT['v6-broken'].v4} = ${PAST_BROKEN_MS} ms.`,
          ja: `待ち時間だけが待ちではありません。そのあと IPv4 の往復 ${RTT['v6-broken'].v4} ms がかかるので、待ち時間は最大で ${CONNECT_LIMIT_MS} − ${RTT['v6-broken'].v4} = ${PAST_BROKEN_MS} ms です。`,
        },
      },
    },
  ];
}
