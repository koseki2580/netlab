/**
 * The TSN lesson's "what if a rule broke?" (REQ-451): the guard band of the
 * 802.1Qbv gate control list. IEEE 802.1Q-2018 §8.6.8.4 lets a queue start a
 * frame only when it can be sent completely before that queue's gate closes;
 * the lesson models this as an all-closed entry before the protected window.
 * With it off, a best-effort frame that started just before the 1 µs control
 * window still holds the link after the window has closed; a closed gate lets
 * no frame start, so the control frame misses its window, and the next
 * window can be overrun the same way: no bound. Every number in the text
 * comes from `bound` in tsn.ts, with the guard band on and off.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  BEST_EFFORT_FRAME_BYTES,
  CYCLE_NS,
  bound,
  cycleShares,
  frameTimeNs,
  windowNs,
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
  const priority = bound('priority', RATE);
  const beNs = frameTimeNs(BEST_EFFORT_FRAME_BYTES, RATE);
  const shares = cycleShares(RATE, false);
  const window = windowNs(RATE);
  const nextCycleNs = CYCLE_NS + kept.ownNs;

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
        en: `${us(values.overrun)}: a best-effort frame can still be on the wire when the window opens, and the control frame goes right after it`,
        ja: `${us(values.overrun)}（窓が開いてもベストエフォートのフレームがまだ回線上にあり得て、制御フレームはその直後に送られる）`,
      },
    },
    {
      id: 'cycle',
      label: {
        en: `No bound: it misses its window and waits for the next cycle (${us(values.cycle)} at the least), whose window can be overrun the same way`,
        ja: `上限なし（自分の窓を逃して次の周期まで待ち、少なくとも ${us(values.cycle)}。次の窓も同じようにはみ出されうる）`,
      },
    },
  ] as const;
  const answer = broken.missesWindow
    ? 'cycle'
    : options.find((option) => option.id !== 'cycle' && values[option.id] === broken.worstPerHopNs)!
        .id;

  return {
    id: 'tsn',
    rule: {
      en: 'Every best-effort gate closes before the control window early enough that a frame it let start has finished when the window opens (the guard band, or the equivalent check that a frame can finish before its gate closes).',
      ja: 'ベストエフォートのゲートは、送り始めたフレームが制御フレームの窓が開くまでに送り終わるよう、早めに閉じます（ガードバンド。ゲートが閉じるまでに送り終わるかを確かめる同等の検査でもかまいません）。',
    },
    question: {
      en: `Same 1 Gb/s port and the same gate control list, with its ${us(window)} control window, but the best-effort gates stay open right up to the moment the control window opens, and the port starts a best-effort frame whenever its gate is open, without checking that the frame will finish before the gate closes. A closed gate still lets no frame start. What is the control frame’s worst-case delay at one switch?`,
      ja: `同じ 1 Gb/s のポートと同じゲート制御リスト（制御フレームの窓は ${us(window)}）ですが、ベストエフォートのゲートは制御フレームの窓が開くその瞬間まで開いたままで、ポートはゲートが開いていれば、閉じるまでに送り終わるかを確かめずにベストエフォートのフレームを送り始めます。閉じたゲートからは、やはりどのフレームも送り始められません。1 台のスイッチでの制御フレームの最悪の遅延はどれくらいでしょう？`,
    },
    options,
    answer,
    withRule: {
      en: `With the guard band, every best-effort gate is closed for ${us(kept.guardBandNs)} before the window: worst case ${us(kept.worstPerHopNs)} per switch, jitter ${us(kept.jitterNs)}, and ${us(keptLong.worstNs)} over ${LONG_PATH_HOPS} switches.`,
      ja: `ガードバンドがあると、窓の前の ${us(kept.guardBandNs)} はベストエフォートのゲートがすべて閉じています。最悪値は 1 台あたり ${us(kept.worstPerHopNs)}、揺らぎ ${us(kept.jitterNs)}、${LONG_PATH_HOPS} 台で ${us(keptLong.worstNs)} です。`,
    },
    withoutRule: {
      en: `Without it, a ${BEST_EFFORT_FRAME_BYTES}-byte frame that started just before the window still holds the link for ${us(broken.blockingNs)}, but the control window lasts only ${us(window)}. When the link is free the control gate has closed, so the control frame cannot start: it waits for the next cycle, ${us(nextCycleNs)} at the least, and a best-effort frame can overrun that window too, so there is no bound. That is worse than strict priority alone (${us(priority.worstPerHopNs)}), where it would at least have gone right after the frame.`,
      ja: `ガードバンドがないと、窓の直前に送り始めた ${BEST_EFFORT_FRAME_BYTES} バイトのフレームがその後も ${us(broken.blockingNs)} 回線を占めますが、制御フレームの窓は ${us(window)} しかありません。回線が空いたときには制御のゲートは閉じているので、制御フレームは送り始められず、次の周期まで、少なくとも ${us(nextCycleNs)} 待ちます。次の窓もベストエフォートのフレームにはみ出されうるので、上限はありません。厳密優先制御だけのとき（${us(priority.worstPerHopNs)}）なら、少なくともそのフレームの直後には送れたので、それより悪くなります。`,
    },
    protects: {
      en: `The schedule alone opens the gate on time but does not free the link; the guard band (or the equivalent length check) does: it keeps a best-effort frame from running over into the window. It costs best effort ${us(kept.guardBandNs)} (${pct(shares.guardBand)}) of every ${us(CYCLE_NS)} cycle, and in exchange no frame that started before the window, ${us(broken.blockingNs)} long at most, runs into it: the control frame goes at once, ${us(kept.worstPerHopNs)} per switch instead of no bound.`,
      ja: `スケジュールだけではゲートが時刻どおりに開いても回線は空きません。回線を空けるのがガードバンド（または同等のフレーム長の検査）で、ベストエフォートのフレームが窓にはみ出すのを防ぎます。代償はベストエフォートが ${us(CYCLE_NS)} の周期ごとに失う ${us(kept.guardBandNs)}（${pct(shares.guardBand)}）で、引き換えに、窓の前に始まったフレーム（最長 ${us(broken.blockingNs)}）が窓にはみ出すことはなくなります。制御フレームはすぐに送られ、上限なしだった遅延が 1 台あたり ${us(kept.worstPerHopNs)} になります。`,
    },
  };
}
