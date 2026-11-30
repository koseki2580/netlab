/**
 * "What if a rule broke?" for the lossless data-centre lesson (REQ-451): a PFC
 * switch sends XOFF early enough that the buffer it has left, the headroom,
 * holds every frame still on the cable while the PAUSE travels. IEEE 802.1Qbb
 * bounds how fast a port must act on PFC; how much headroom that needs is
 * informative good practice (its Annex N), not a requirement. With no
 * headroom, XOFF goes out only once the buffer is full: the frames in flight
 * have nowhere to go.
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
      : off.drops >= 0.8 * plain.drops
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
      en: `With no headroom, XOFF goes out only once the buffer is full, so every frame still on the cable, and every frame the senders put on it before the PAUSE reaches them, is dropped: ${off.pauses} XOFFs, ${off.drops} of ${off.offered} frames dropped, close to the ${plain.drops} of plain Ethernet without PFC.`,
      ja: `ヘッドルームがない場合、XOFF はバッファが満杯になってから送られるので、ケーブル上のフレームも、PAUSE が届くまでに送り手が送ったフレームもすべて捨てられます。XOFF は ${off.pauses} 回、${off.offered} フレームのうち ${off.drops} フレームが捨てられ、PFC のない普通のイーサネットの ${plain.drops} フレームに近い数です。`,
    },
    protects: {
      en: `A PAUSE needs ${oneWayTicks(cableMetres)} frame times to cross a ${cableMetres} m cable, and the frames already sent keep coming. Headroom is the room for them: without it PFC is lossless in name only (${off.drops} frames lost); with it, ${on.drops}. IEEE 802.1Qbb bounds how quickly a port must act on PFC; sizing the headroom from that delay is informative good practice (its Annex N).`,
      ja: `PAUSE が ${cableMetres} m のケーブルを渡るのに ${oneWayTicks(cableMetres)} フレーム時間かかり、その間もすでに送られたフレームは届き続けます。ヘッドルームはその置き場です。これがなければ PFC は名ばかりのロスレスで（${off.drops} フレームが失われる）、あれば ${on.drops} フレームです。IEEE 802.1Qbb が定めるのは PFC に応じるまでの遅延の上限で、その遅延からヘッドルームを見積もるのは参考情報（附属書 N）の推奨のやり方です。`,
    },
  };
}
