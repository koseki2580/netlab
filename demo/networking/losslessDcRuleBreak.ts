/**
 * "What if a rule broke?" for the lossless data-centre lesson (REQ-451): a PFC
 * switch sends XOFF early enough that the buffer it has left, the headroom,
 * holds every frame still on the cable while the PAUSE travels (IEEE
 * 802.1Qbb, Annex N, buffer requirements). With no headroom, XOFF is due only when the
 * buffer is already full: the frames in flight have nowhere to go.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { DEFAULT_CONFIG, oneWayTicks, simulate, type IncastOutcome } from './losslessDc';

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

/** The lesson's default 8-to-1 incast with PFC, with its headroom or with none. */
export function incast(headroom: boolean): IncastOutcome {
  return simulate('pfc', {
    ...DEFAULT_CONFIG,
    headroomFrames: headroom ? DEFAULT_CONFIG.headroomFrames : 0,
  });
}

export function losslessDcRuleBreak(): RuleBreakSpec {
  const on = incast(true);
  const off = incast(false);
  const plain = simulate('plain');
  const { senders, bufferFrames, headroomFrames, cableMetres } = DEFAULT_CONFIG;
  const answer =
    off.drops === 0
      ? 'nothing'
      : off.drops >= plain.drops
        ? 'like-plain'
        : off.pauses > on.pauses
          ? 'more-pauses'
          : 'a-few';
  return {
    id: 'lossless-dc',
    rule: {
      en: `A PFC switch keeps headroom: it sends XOFF while ${senders} × ${headroomFrames} frames of its ${bufferFrames}-frame buffer are still free, room for what is still on the cable (IEEE 802.1Qbb).`,
      ja: `PFC のスイッチはヘッドルームを残します。${bufferFrames} フレームのバッファのうち ${senders} × ${headroomFrames} フレームがまだ空いているうちに XOFF を送り、ケーブルの上にまだあるフレームの置き場にします（IEEE 802.1Qbb）。`,
    },
    question: {
      en: `The same ${senders}-to-1 incast over ${cableMetres} m cables. If the switch kept no headroom and sent XOFF only once its buffer was full, what would happen?`,
      ja: `同じ ${senders} 対 1 のインキャストで、ケーブルは ${cableMetres} m です。スイッチがヘッドルームを残さず、バッファが満杯になってから XOFF を送るとしたら、どうなるでしょう？`,
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing is lost: PAUSE still stops the senders in time',
          ja: '何も失われない。PAUSE はやはり間に合って送り手を止める',
        },
      },
      {
        id: 'a-few',
        label: {
          en: 'A few frames are lost, the ones on the cable at each PAUSE',
          ja: 'PAUSE のたびに、ケーブル上にあった数フレームだけが失われる',
        },
      },
      {
        id: 'like-plain',
        label: {
          en: 'About as many frames are lost as with no PFC at all',
          ja: 'PFC がないときと同じくらいのフレームが失われる',
        },
      },
      {
        id: 'more-pauses',
        label: {
          en: 'Nothing is lost, but the senders are paused far more often',
          ja: '何も失われないが、送り手が止められる回数がずっと増える',
        },
      },
    ],
    answer,
    withRule: {
      en: `With ${headroomFrames} frames of headroom per port: ${on.pauses} XOFFs, ${on.drops} frames dropped, all ${on.delivered} delivered.`,
      ja: `ポートあたり ${headroomFrames} フレームのヘッドルームがある場合：XOFF は ${on.pauses} 回、捨てられたフレームは ${on.drops}、${on.delivered} フレームすべてが届きます。`,
    },
    withoutRule: {
      en: `With no headroom: the switch sent ${off.pauses} XOFFs, and ${off.drops} of ${off.offered} frames were dropped, the same ${plain.drops} as plain Ethernet without PFC. The queue already overflows on arrival, before the switch ever reaches its XOFF point.`,
      ja: `ヘッドルームがない場合：送られた XOFF は ${off.pauses} 回で、${off.offered} フレームのうち ${off.drops} フレームが捨てられました。PFC のない普通のイーサネットと同じ ${plain.drops} フレームです。スイッチが XOFF を送る点に着く前に、届いたフレームでバッファがあふれてしまいます。`,
    },
    protects: {
      en: `A PAUSE needs ${oneWayTicks(cableMetres)} frame times to cross a ${cableMetres} m cable, and the frames already sent keep coming. Headroom is the room for them: without it PFC is lossless in name only (${off.drops} frames lost); with it, ${on.drops}.`,
      ja: `PAUSE が ${cableMetres} m のケーブルを渡るのに ${oneWayTicks(cableMetres)} フレーム時間かかり、その間もすでに送られたフレームは届き続けます。ヘッドルームはその置き場です。これがなければ PFC は名ばかりのロスレスで（${off.drops} フレームが失われる）、あれば ${on.drops} フレームです。`,
    },
  };
}
