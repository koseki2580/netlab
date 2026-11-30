/**
 * "What if a rule broke?" for the modern congestion control lesson (REQ-451):
 * CUBIC never lets its window fall below the Reno-friendly estimate W_est
 * (RFC 9438 §4.3, the "Reno-friendly region"). With that rule off, on a small,
 * short path CUBIC follows its cubic curve alone and takes K seconds to get
 * back, far longer than Reno on the same path.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { cubicRecovery, renoRecovery, windowPackets } from './tcpCubic';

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

/** The path the question is asked on: the lesson's 100 Mb/s choice at 10 ms. */
export const RULE_BREAK_BPS = 100e6;
export const RULE_BREAK_RTT_MS = 10;

/** Reno's and CUBIC's recovery on the question's path, with the Reno-friendly region on or off. */
export function shortPath(renoFriendly: boolean) {
  const w = windowPackets(RULE_BREAK_BPS, RULE_BREAK_RTT_MS);
  return {
    w,
    reno: renoRecovery(w, RULE_BREAK_RTT_MS),
    cubic: cubicRecovery(w, RULE_BREAK_RTT_MS, renoFriendly),
  };
}

export function tcpCubicRuleBreak(): RuleBreakSpec {
  const on = shortPath(true);
  const off = shortPath(false);
  const ms = (s: number) => Math.round(s * 1000);
  const sec = (s: number) => s.toFixed(1);
  const times = Math.round(off.cubic.seconds / off.reno.seconds);
  const answer =
    Math.abs(off.cubic.seconds - on.cubic.seconds) < 0.001
      ? 'same'
      : off.cubic.seconds > 2 * off.reno.seconds
        ? 'much-slower'
        : 'faster';
  return {
    id: 'tcp-cubic',
    rule: {
      en: 'CUBIC’s window never falls below W_est, its estimate of the window a Reno flow would have by now (RFC 9438 §4.3, the Reno-friendly region).',
      ja: 'CUBIC のウィンドウは、いま Reno のフローなら持っているはずのウィンドウ W_est を下回りません（RFC 9438 §4.3、Reno 相当の領域）。',
    },
    question: {
      en: `On a 100 Mb/s path with a ${RULE_BREAK_RTT_MS} ms round trip (a window of ${on.w} packets), one packet is lost. If CUBIC followed only its cubic curve and ignored W_est, what would happen?`,
      ja: `100 Mb/s、往復 ${RULE_BREAK_RTT_MS} ms の経路（ウィンドウ ${on.w} パケット）で 1 パケットが失われます。CUBIC が W_est を無視して 3 次曲線だけに従ったら、どうなるでしょう？`,
    },
    options: [
      {
        id: 'same',
        label: {
          en: 'Nothing changes: the cubic curve is always the faster of the two',
          ja: '何も変わらない。3 次曲線のほうがいつも速い',
        },
      },
      {
        id: 'much-slower',
        label: {
          en: 'CUBIC takes many times longer than Reno to get its window back',
          ja: 'CUBIC がウィンドウを取り戻すのに、Reno の何倍もかかる',
        },
      },
      {
        id: 'faster',
        label: {
          en: 'CUBIC gets back sooner, because nothing holds it to Reno’s pace',
          ja: 'Reno の速さに縛られないので、CUBIC がもっと早く戻る',
        },
      },
      {
        id: 'halves',
        label: {
          en: 'CUBIC drops to half its window after the loss, like Reno',
          ja: '損失のあと、Reno と同じくウィンドウが半分になる',
        },
      },
    ],
    answer,
    withRule: {
      en: `With W_est: CUBIC drops to ${Math.round(on.cubic.after)} packets and is back after ${ms(on.cubic.seconds)} ms; Reno, from ${Math.round(on.reno.after)}, after ${ms(on.reno.seconds)} ms.`,
      ja: `W_est あり：CUBIC は ${Math.round(on.cubic.after)} パケットに下がり、${ms(on.cubic.seconds)} ms で戻ります。Reno は ${Math.round(on.reno.after)} パケットから ${ms(on.reno.seconds)} ms で戻ります。`,
    },
    withoutRule: {
      en: `Without W_est: CUBIC still starts from ${Math.round(off.cubic.after)} packets, but is back only after K = ${sec(off.cubic.seconds)} s, about ${times} times as long as Reno’s ${ms(off.reno.seconds)} ms.`,
      ja: `W_est なし：CUBIC は同じく ${Math.round(off.cubic.after)} パケットから始まりますが、戻るのは K = ${sec(off.cubic.seconds)} 秒後で、Reno の ${ms(off.reno.seconds)} ms の約 ${times} 倍かかります。`,
    },
    protects: {
      en: `K depends on the window, not on the round trip, so on a small, short path the cubic curve is slow: ${sec(off.cubic.seconds)} s here. W_est keeps CUBIC close to Reno there (${ms(on.cubic.seconds)} ms against ${ms(on.reno.seconds)} ms), so CUBIC never does worse than the TCP it replaced on the paths Reno already handles well.`,
      ja: `K はウィンドウで決まり往復時間には関係しないので、小さく短い経路では 3 次曲線は遅くなります（ここでは ${sec(off.cubic.seconds)} 秒）。W_est があるので、そうした経路でも CUBIC は Reno に近い速さで戻れます（Reno の ${ms(on.reno.seconds)} ms に対して ${ms(on.cubic.seconds)} ms）。Reno がもともと得意な経路で、CUBIC が置き換え前の TCP より悪くならないための規則です。`,
    },
  };
}
