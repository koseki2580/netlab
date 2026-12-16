/**
 * "What if a rule broke?" for the VoIP lesson (REQ-451): RFC 3264 §6.1, the
 * answer to a two-way stream contains at least one codec from the offer (it MAY
 * name others, which cannot be sent because they were not offered). With the rule off, a
 * callee that supports only G.722 answers 200 OK with G.722, which the caller
 * never offered and cannot use: the call connects with no voice, where the
 * rule gives a clean 488 Not Acceptable Here.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { CODECS, OFFERED, callSetup, type CalleeId, type CallSetup } from './voip';
import { CODEC_NAMES } from './voipChallenges';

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

/** The callee the rule break is asked about. */
export const RULE_BREAK_CALLEE: CalleeId = 'g722-only';

export interface AnswerRuleResult {
  readonly setup: CallSetup;
  /** Whether the caller can send and play the chosen codec: only what it offered. */
  readonly callerCanUse: boolean;
}

export function answerRuleResult(answerFromOffer: boolean): AnswerRuleResult {
  const setup = callSetup(RULE_BREAK_CALLEE, answerFromOffer);
  return { setup, callerCanUse: setup.chosen !== null && OFFERED.includes(setup.chosen) };
}

export function voipRuleBreak(): RuleBreakSpec {
  const on = answerRuleResult(true);
  const off = answerRuleResult(false);
  const answer =
    off.setup.status !== 200 ? 'refused' : off.callerCanUse ? 'caller-adapts' : 'silent';
  const offered = OFFERED.map((codec) => CODEC_NAMES[codec]);
  const chosenOff = off.setup.chosen ? CODEC_NAMES[off.setup.chosen] : '—';
  const ptOff = off.setup.chosen ? CODECS[off.setup.chosen].payloadType : '—';
  const labels = (setup: CallSetup) => setup.ladder.map((message) => message.label).join(', ');
  return {
    id: 'voip-answer-from-offer',
    rule: {
      en: 'For a two-way call, the callee’s SDP answer must contain at least one codec from the caller’s offer. It may name others too, but those cannot be sent, because they were not offered (RFC 3264 §6.1).',
      ja: '双方向の通話では、着信側の SDP アンサーに、発信側のオファーにあったコーデックが少なくとも 1 つ必要です。ほかのコーデックも書けますが、オファーになかったので送ることはできません（RFC 3264 §6.1）。',
    },
    question: {
      en: `The caller offers ${offered.join(' and ')}; the callee’s phone supports only ${CODEC_NAMES.g722}. If the callee could answer with only its own codec, which was not offered, what would happen?`,
      ja: `発信側は ${offered.join(' と ')} をオファーし、着信側の電話は ${CODEC_NAMES.g722} にしか対応していません。着信側が、オファーになかった自分のコーデックだけを書いてアンサーできるとしたら、どうなるでしょう？`,
    },
    options: [
      {
        id: 'refused',
        label: {
          en: 'Nothing changes: the call is still refused with 488 Not Acceptable Here.',
          ja: '何も変わらない。呼は今までどおり 488 Not Acceptable Here で拒否される。',
        },
      },
      {
        id: 'caller-adapts',
        label: {
          en: `The caller switches to ${CODEC_NAMES.g722}, and the call works with the callee’s codec.`,
          ja: `発信側が ${CODEC_NAMES.g722} に合わせ、着信側のコーデックで通話できる。`,
        },
      },
      {
        id: 'silent',
        label: {
          en: 'The call is answered and connects, but no voice gets through in either direction.',
          ja: '呼は応答されてつながるが、どちらの向きにも音声が届かない。',
        },
      },
      {
        id: 'fallback',
        label: {
          en: `Both phones fall back to ${CODEC_NAMES.pcmu}, which every phone supports.`,
          ja: `どの電話も対応している ${CODEC_NAMES.pcmu} に、両方が切り替える。`,
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, nothing in the offer is left for the callee, so it refuses at once: ${labels(on.setup)}. The status is ${on.setup.status}, no RTP flows, and the caller knows immediately that this call cannot work.`,
      ja: `規則があると、オファーの中に着信側が使えるものが残らないので、すぐに拒否します。やりとりは ${labels(on.setup)} です。ステータスは ${on.setup.status} で RTP は流れず、発信側はこの呼が成り立たないことをすぐに知ります。`,
    },
    withoutRule: {
      en: `Without it, the callee answers ${off.setup.status} OK with ${chosenOff} (payload type ${ptOff}): ${labels(off.setup)}. The call looks connected and RTP ports are set, but the caller offered only ${offered.join(' and ')}: it has no ${chosenOff} to decode what it receives, and nothing to send that the callee can play. Both people hear silence.`,
      ja: `規則がないと、着信側は ${chosenOff}（ペイロードタイプ ${ptOff}）で ${off.setup.status} OK を返します。やりとりは ${labels(off.setup)} です。呼はつながったように見え、RTP のポートも決まりますが、発信側がオファーしたのは ${offered.join(' と ')} だけです。受け取った ${chosenOff} を復号できず、相手が再生できる形で送ることもできません。2 人とも無音を聞くことになります。`,
    },
    protects: {
      en: `The offer is the caller’s promise of what it can receive and send; the answer must share at least one codec with it, so a 200 OK means both sides have a codec to talk with. When nothing fits, the rule turns a silent, “connected” call into a clear ${on.setup.status} that the caller can act on, for example by retrying with other codecs or through a gateway that transcodes.`,
      ja: `オファーは、発信側が受け取れて送れるものの約束です。アンサーはそのうち少なくとも 1 つを含まなければならないので、200 OK は両者に共通のコーデックがあることを意味します。合うものがないとき、この規則は「つながっているのに無音」の呼を、発信側が対処できるはっきりした ${on.setup.status} に変えます。たとえば別のコーデックで再試行したり、変換（トランスコード）するゲートウェイを経由したりできます。`,
    },
  };
}
