/**
 * "What if a rule broke?" for the Wi-Fi roaming lesson (REQ-451): the roam
 * margin (hysteresis). The phone leaves its AP only for one at least
 * `marginDb` stronger. IEEE 802.11 does not standardise this: it leaves the
 * roam decision to the station, and the margin is common phone/vendor roaming
 * logic. The analogous standardised rule is the `Hys` hysteresis of LTE
 * measurement event A3 (3GPP TS 36.331 §5.5.4.4). Real signals
 * fade by a few dB from step to step (modelled here as ±FADING_DB); without
 * the margin the phone bounces between neighbouring APs near each cell edge,
 * and every bounce is a full roam.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  CALL_GAP_BUDGET_MS,
  DEFAULT_POLICY,
  callVerdict,
  roamTime,
  walk,
  type Roam,
} from './wifiRoaming';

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

/** How far each AP's signal swings above and below its curve, dB. */
export const FADING_DB = 3;

export interface MarginResult {
  readonly roams: readonly Roam[];
  /** Roams back to an AP behind the walker (AP2 → AP1, AP3 → AP2). */
  readonly bounces: number;
  /** Total voice gap over the walk with full 802.1X on every roam, ms. */
  readonly gapMs: number;
  /** Roams whose gap is longer than the call can hide. */
  readonly breaks: number;
  /** Voice packets lost over the walk (at most). */
  readonly packetsLost: number;
  readonly weakestDbm: number;
}

/** The corridor walk at the lesson's default threshold, with fading, margin on or off. */
export function marginResult(margin: boolean): MarginResult {
  const walked = walk(
    { ...DEFAULT_POLICY, marginDb: margin ? DEFAULT_POLICY.marginDb : 0 },
    FADING_DB,
  );
  const perRoam = callVerdict(roamTime('full-8021x').totalMs);
  return {
    roams: walked.roams,
    bounces: walked.roams.filter((roam) => roam.to < roam.from).length,
    gapMs: walked.roams.length * perRoam.gapMs,
    breaks: perRoam.survives ? 0 : walked.roams.length,
    packetsLost: walked.roams.length * perRoam.packetsLost,
    weakestDbm: walked.weakestDbm,
  };
}

const at = (roams: readonly Roam[]) => roams.map((roam) => `${roam.atM} m`);
const span = (roams: readonly Roam[]) => `${roams[0]!.atM}–${roams[roams.length - 1]!.atM} m`;

export function wifiRoamingRuleBreak(): RuleBreakSpec {
  const on = marginResult(true);
  const off = marginResult(false);
  const answer =
    off.roams.length === 0
      ? 'stuck'
      : off.bounces > 0
        ? 'ping-pong'
        : off.weakestDbm > on.weakestDbm
          ? 'better'
          : 'same';
  const perRoamMs = roamTime('full-8021x').totalMs;
  const firstEdge = off.roams.filter((roam) => roam.atM < 45);
  const secondEdge = off.roams.filter((roam) => roam.atM >= 45);
  return {
    id: 'wifi-roaming-margin',
    rule: {
      en: `The phone leaves its AP only when the current AP is below the threshold AND another AP is at least ${DEFAULT_POLICY.marginDb} dB stronger: a roam margin, or hysteresis. IEEE 802.11 leaves the roam decision to the phone; this margin is how phones and vendors' roaming logic commonly decide, not a rule of the standard.`,
      ja: `電話が AP を離れるのは、今の AP がしきい値より弱く、しかもほかの AP が ${DEFAULT_POLICY.marginDb} dB 以上強いときだけです。これをローミングのマージン（ヒステリシス）と呼びます。IEEE 802.11 はローミングの判断を端末に任せていて、このマージンは規格の決まりではなく、端末やベンダーのローミング処理がよく使う判断方法です。`,
    },
    question: {
      en: `Real signals rise and fall by a few dB from one step to the next; here each AP's signal swings ${FADING_DB} dB above and below its curve. Suppose the phone dropped the margin and moved to whichever AP is stronger as soon as its own AP is below ${DEFAULT_POLICY.thresholdDbm} dBm. Every roam is a full 802.1X re-authentication. What happens on the walk down the corridor?`,
      ja: `実際の電波は、一歩ごとに数 dB 強まったり弱まったりします。ここでは各 AP の電波が曲線の上下に ${FADING_DB} dB ずつ揺れるとします。電話がマージンをやめ、自分の AP が ${DEFAULT_POLICY.thresholdDbm} dBm より弱くなったら、その時点で強いほうの AP へすぐ移るとしたら、どうなるでしょう？ ローミングのたびに 802.1X 認証をやり直します。廊下を歩くと何が起きますか？`,
    },
    options: [
      {
        id: 'better',
        label: {
          en: 'The call gets better: the phone always sits on the strongest AP, so its signal never gets as weak.',
          ja: '通話は良くなる。電話はいつもいちばん強い AP につながるので、電波がそれほど弱くならない。',
        },
      },
      {
        id: 'ping-pong',
        label: {
          en: 'Near each cell edge the phone bounces back and forth between two APs, and every bounce is another gap in the call.',
          ja: 'セルの境目のあたりで、電話が 2 台の AP の間を行ったり来たりし、そのたびに通話が途切れる。',
        },
      },
      {
        id: 'same',
        label: {
          en: 'Nothing much changes: it still roams twice, only a few metres earlier.',
          ja: 'ほとんど変わらない。ローミングは 2 回のままで、少し手前で起きるだけ。',
        },
      },
      {
        id: 'stuck',
        label: {
          en: 'The phone never roams and loses the signal at the far end.',
          ja: '電話は一度もローミングせず、廊下の奥で電波を失う。',
        },
      },
    ],
    answer,
    withRule: {
      en: `Computed with the same ±${FADING_DB} dB fading as the rule-off chart, not the smooth curves the chart shows with the rule on. With the ${DEFAULT_POLICY.marginDb} dB margin, the ${FADING_DB} dB wobble cannot push the phone back: it roams ${on.roams.length} times, at ${at(on.roams).join(' and ')}. At ${perRoamMs} ms per roam that is ${on.gapMs} ms of silence and about ${on.packetsLost} voice packets lost over the whole walk. The weakest signal it stays on is ${on.weakestDbm.toFixed(1)} dBm.`,
      ja: `この数値は、規則を外したときのグラフと同じ ±${FADING_DB} dB の揺れで計算しています（規則があるときのグラフのなめらかな曲線ではありません）。${DEFAULT_POLICY.marginDb} dB のマージンがあると、${FADING_DB} dB の揺れでは電話は元の AP に戻りません。ローミングは ${at(on.roams).join(' と ')} の ${on.roams.length} 回です。1 回 ${perRoamMs} ms なので、歩き終えるまでに無音は ${on.gapMs} ms、失われる音声パケットは約 ${on.packetsLost} 個です。つながっている間のいちばん弱い電波は ${on.weakestDbm.toFixed(1)} dBm です。`,
    },
    withoutRule: {
      en: `Without it, the phone roams ${off.roams.length} times: ${firstEdge.length} times between ${span(firstEdge)} and ${secondEdge.length} times between ${span(secondEdge)}, ${off.bounces} of them going back to an AP it had just left. Each roam takes ${perRoamMs} ms, longer than the ${CALL_GAP_BUDGET_MS} ms the call can hide, so the call breaks up ${off.breaks} times: ${off.gapMs} ms of silence and about ${off.packetsLost} voice packets lost. Its weakest signal is ${off.weakestDbm.toFixed(1)} dBm, a little better than ${on.weakestDbm.toFixed(1)} dBm, which is no help while the voice keeps cutting out.`,
      ja: `マージンがないと、電話は ${off.roams.length} 回ローミングします。${span(firstEdge)} の間で ${firstEdge.length} 回、${span(secondEdge)} の間で ${secondEdge.length} 回で、そのうち ${off.bounces} 回は離れたばかりの AP へ戻る動きです。1 回 ${perRoamMs} ms かかり、通話が隠せる ${CALL_GAP_BUDGET_MS} ms より長いので、通話は ${off.breaks} 回途切れます。無音は合計 ${off.gapMs} ms、失われる音声パケットは約 ${off.packetsLost} 個です。いちばん弱い電波は ${off.weakestDbm.toFixed(1)} dBm で ${on.weakestDbm.toFixed(1)} dBm より少し良いものの、音声が何度も途切れるのでは意味がありません。`,
    },
    protects: {
      en: `The margin makes a roam worth its cost: the phone moves only when the new AP is clearly better, so a signal that wobbles by ${FADING_DB} dB around the cell edge cannot trigger a move and a move back. Here it saves ${off.roams.length - on.roams.length} roams and ${off.gapMs - on.gapMs} ms of silence. A faster roam (802.11r) makes each bounce cheaper, but only the margin stops the bouncing.`,
      ja: `マージンは、ローミングがその代償に見合うときだけ起きるようにします。新しい AP がはっきり良いときにしか移らないので、セルの境目で ${FADING_DB} dB 揺れる電波では「移って戻る」が起きません。この廊下ではローミングを ${off.roams.length - on.roams.length} 回、無音を ${off.gapMs - on.gapMs} ms 減らしています。802.11r で 1 回のローミングを速くすれば行き来の代償は小さくなりますが、行き来そのものを止めるのはマージンだけです。`,
    },
  };
}
