/**
 * The TSN lesson's "what if a rule broke?" (REQ-451): the guard band of the
 * 802.1Qbv gate control list. IEEE 802.1Q-2018 §8.6.8.4 lets a queue start a
 * frame only when it can be sent completely before that queue's gate closes;
 * the lesson models this as an all-closed entry before the protected window.
 * Every number in the text comes from `bound` in tsn.ts, with the guard band
 * on and off.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  BEST_EFFORT_FRAME_BYTES,
  CYCLE_NS,
  bound,
  cycleShares,
  frameTimeNs,
  type RateMbps,
} from './tsn';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

/** The lesson's scene: one 1 Gb/s egress port. */
const RATE: RateMbps = 1000;
/** The path the comparison's hops slider reaches at most. */
const LONG_PATH_HOPS = 8;

const us = (ns: number) => `${Number((ns / 1000).toFixed(3))} µs`;
const pct = (share: number) => `${Number((share * 100).toFixed(2))} %`;

export function tsnRuleBreak(): RuleBreakSpec {
  const kept = bound('qbv', RATE);
  const broken = bound('qbv', RATE, 1, false);
  const keptLong = bound('qbv', RATE, LONG_PATH_HOPS);
  const brokenLong = bound('qbv', RATE, LONG_PATH_HOPS, false);
  const beNs = frameTimeNs(BEST_EFFORT_FRAME_BYTES, RATE);
  const shares = cycleShares(RATE, false);

  const values = {
    same: kept.worstPerHopNs,
    overrun: beNs + kept.ownNs,
    half: beNs / 2 + kept.ownNs,
    cycle: CYCLE_NS + kept.ownNs,
  } as const;
  const options = [
    {
      id: 'same',
      label: {
        en: `Still ${us(values.same)}: the window is reserved for the control class, so it goes at once`,
        ja: `${us(values.same)} のまま（窓は制御クラス専用なので、すぐに送られる）`,
      },
    },
    {
      id: 'half',
      label: {
        en: `${us(values.half)}: a best-effort frame is half sent, on average, when the window opens`,
        ja: `${us(values.half)}（窓が開くとき、ベストエフォートのフレームは平均して半分送られている）`,
      },
    },
    {
      id: 'overrun',
      label: {
        en: `${us(values.overrun)}: a best-effort frame can still be on the wire when the window opens`,
        ja: `${us(values.overrun)}（窓が開いても、ベストエフォートのフレームがまだ回線上にあり得る）`,
      },
    },
    {
      id: 'cycle',
      label: {
        en: `${us(values.cycle)}: it misses its window and waits for the next cycle`,
        ja: `${us(values.cycle)}（自分の窓を逃し、次の周期まで待つ）`,
      },
    },
  ] as const;
  const answer = options.find((option) => values[option.id] === broken.worstPerHopNs)!.id;

  return {
    id: 'tsn',
    rule: {
      en: 'Every best-effort gate closes before the control window early enough that a frame it let start has finished when the window opens (the guard band).',
      ja: 'ベストエフォートのゲートは、送り始めたフレームが制御フレームの窓が開くまでに送り終わるよう、早めに閉じます（ガードバンド）。',
    },
    question: {
      en: `Same 1 Gb/s port and the same gate control list, but the best-effort gates stay open right up to the moment the control window opens. What is the control frame’s worst-case delay at one switch?`,
      ja: `同じ 1 Gb/s のポートと同じゲート制御リストですが、ベストエフォートのゲートは制御フレームの窓が開くその瞬間まで開いたままです。1 台のスイッチでの制御フレームの最悪の遅延は？`,
    },
    options,
    answer,
    withRule: {
      en: `With the guard band, every best-effort gate is closed for ${us(kept.guardBandNs)} before the window: worst case ${us(kept.worstPerHopNs)} per switch, jitter ${us(kept.jitterNs)}, and ${us(keptLong.worstNs)} over ${LONG_PATH_HOPS} switches.`,
      ja: `ガードバンドがあると、窓の前の ${us(kept.guardBandNs)} はベストエフォートのゲートがすべて閉じています。最悪値は 1 台あたり ${us(kept.worstPerHopNs)}、揺らぎ ${us(kept.jitterNs)}、${LONG_PATH_HOPS} 台で ${us(keptLong.worstNs)} です。`,
    },
    withoutRule: {
      en: `Without it, a ${BEST_EFFORT_FRAME_BYTES}-byte frame that started just before the window still holds the link for ${us(broken.blockingNs)}: worst case ${us(broken.worstPerHopNs)} per switch, jitter ${us(broken.jitterNs)}, and ${us(brokenLong.worstNs)} over ${LONG_PATH_HOPS} switches — exactly what strict priority alone gave.`,
      ja: `ガードバンドがないと、窓の直前に送り始めた ${BEST_EFFORT_FRAME_BYTES} バイトのフレームがその後も ${us(broken.blockingNs)} 回線を占めます。最悪値は 1 台あたり ${us(broken.worstPerHopNs)}、揺らぎ ${us(broken.jitterNs)}、${LONG_PATH_HOPS} 台で ${us(brokenLong.worstNs)} となり、厳密優先制御だけのときとまったく同じです。`,
    },
    protects: {
      en: `The schedule alone opens the gate on time but does not free the link; the guard band does. It costs best effort ${us(kept.guardBandNs)} (${pct(shares.guardBand)}) of every ${us(CYCLE_NS)} cycle, and in exchange the control frame never waits behind a frame that started before its window: ${us(broken.blockingNs)} of waiting per switch becomes 0.`,
      ja: `スケジュールだけではゲートが時刻どおりに開いても回線は空きません。回線を空けるのがガードバンドです。代償はベストエフォートが ${us(CYCLE_NS)} の周期ごとに失う ${us(kept.guardBandNs)}（${pct(shares.guardBand)}）で、引き換えに制御フレームは窓の前に始まったフレームの後ろで待たなくなります。1 台あたり ${us(broken.blockingNs)} の待ちが 0 になります。`,
    },
  };
}
