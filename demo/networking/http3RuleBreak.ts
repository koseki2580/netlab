/**
 * "What if a rule broke?" for the HTTP/3 lesson (REQ-451): QUIC keeps the
 * bytes of each stream in order, and only within that stream; data of one
 * stream is never held back by a gap in another (RFC 9000 §2.2). With that
 * rule off the receiver hands data on in one order for the whole connection,
 * as TCP does, so every stream sent after the lost packet waits for it.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  Http3Orchestrator,
  type Http3Run,
} from '../../src/layers/l7-application/h3/Http3Orchestrator';
import { HTTP3_DEFAULT_LOST, HTTP3_PATHS } from './http3Challenges';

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

/** The stream that loses a packet in the rule-break question. */
export const RULE_BREAK_LOST = HTTP3_DEFAULT_LOST;

/** The lesson's run, with QUIC's per-stream ordering on or off. */
export function http3RunWith(lost: bigint | null, perStreamOrder: boolean): Http3Run {
  const run = new Http3Orchestrator().runRequests(
    HTTP3_PATHS,
    lost === null ? {} : { lostStreamId: lost },
  );
  if (perStreamOrder || lost === null) return run;
  // One connection-wide order: every stream sent from the lost one on waits
  // (the responses go out one after another, in stream order).
  return {
    ...run,
    streams: run.streams.map((stream) => ({
      ...stream,
      status: stream.id >= lost ? 'stalled' : 'complete',
    })),
  };
}

export interface OrderResult {
  readonly stalled: readonly string[];
  readonly complete: readonly string[];
}

export function orderResult(perStreamOrder: boolean): OrderResult {
  const run = http3RunWith(RULE_BREAK_LOST, perStreamOrder);
  const ids = (status: 'stalled' | 'complete') =>
    run.streams.filter((s) => s.status === status).map((s) => String(s.id));
  return { stalled: ids('stalled'), complete: ids('complete') };
}

const list = (ids: readonly string[], and: string) =>
  ids.length <= 1 ? ids.join('') : `${ids.slice(0, -1).join(', ')} ${and} ${ids[ids.length - 1]}`;
const listJa = (ids: readonly string[]) => ids.join('・');

export function http3RuleBreak(): RuleBreakSpec {
  const on = orderResult(true);
  const off = orderResult(false);
  const total = HTTP3_PATHS.length;
  const lost = String(RULE_BREAK_LOST);
  const answer =
    off.stalled.length === total
      ? 'all-stall'
      : off.stalled.length > on.stalled.length
        ? 'after-loss'
        : 'only-lost';
  return {
    id: 'http3-per-stream-order',
    rule: {
      en: 'QUIC keeps each stream’s bytes in order within that stream only; a gap in one stream never holds back another (RFC 9000 §2.2).',
      ja: 'QUIC は各ストリームのバイトを、そのストリームの中でだけ順番どおりに渡します。あるストリームの穴が、ほかのストリームを止めることはありません（RFC 9000 §2.2）。',
    },
    question: {
      en: `This question fixes the loss on stream ${lost}, whatever stream you chose above. The four responses are sent one after another, streams 0, 4, 8 and 12, and a packet of stream ${lost} is lost. If the receiver kept one order for the whole connection instead, which requests would wait for the resend?`,
      ja: `この問いでは、上で選んだストリームにかかわらず、ロスをストリーム ${lost} に固定します。4 つの応答はストリーム 0・4・8・12 の順に続けて送られ、ストリーム ${lost} のパケットが 1 つ失われます。受け手が接続全体で 1 つの順番を守るとしたら、再送を待つのはどのリクエストでしょう？`,
    },
    options: [
      {
        id: 'only-lost',
        label: {
          en: `Still only stream ${lost}: the others have all their own data.`,
          ja: `やはりストリーム ${lost} だけ。ほかのストリームは自分のデータがそろっているから。`,
        },
      },
      {
        id: 'after-loss',
        label: {
          en: `Stream ${lost} and every stream sent after it; the stream sent before the loss completes.`,
          ja: `ストリーム ${lost} と、そのあとに送られたストリームすべて。ロスより前に送られたストリームは完了する。`,
        },
      },
      {
        id: 'all-stall',
        label: {
          en: 'All four: one lost packet stalls the whole connection.',
          ja: '4 つすべて。1 つのパケットの損失で接続全体が止まる。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With the rule, stream ${list(on.stalled, 'and')} waits for the resend and ${on.complete.length} of ${total} streams (${list(on.complete, 'and')}) complete.`,
      ja: `規則があると、再送を待つのはストリーム ${listJa(on.stalled)} だけで、${total} 本のうち ${on.complete.length} 本（${listJa(on.complete)}）が完了します。`,
    },
    withoutRule: {
      en: `Without it, streams ${list(off.stalled, 'and')} wait and only ${off.complete.length} of ${total} (${list(off.complete, 'and')}) completes. Stream ${off.complete.join(', ')} got through because all its bytes came before the gap; everything after the gap is held back even though it arrived, which is exactly TCP’s head-of-line blocking under HTTP/2.`,
      ja: `規則がないと、ストリーム ${listJa(off.stalled)} が待ち、${total} 本のうち完了するのは ${off.complete.length} 本（${listJa(off.complete)}）だけです。ストリーム ${off.complete.join('・')} が届いたのは、そのバイトがすべて穴より前にあったからです。穴より後ろは届いていても渡されません。HTTP/2 の下の TCP で起きるヘッドオブラインブロッキングそのものです。`,
    },
    protects: {
      en: `The rule keeps a loss local: here it saves ${off.stalled.length - on.stalled.length} of ${total} requests from waiting a round trip for a packet that was not theirs. That is the reason HTTP/3 moved from TCP to QUIC — each stream has its own offsets, so the receiver can hand on any stream whose bytes are complete. Simplified: the responses go out one after another in stream order; real servers interleave them, which under one connection-wide order would stall even more.`,
      ja: `この規則はロスの影響をその場にとどめます。この例では ${total} 本のうち ${off.stalled.length - on.stalled.length} 本のリクエストが、自分のものでもないパケットのために 1 往復待たずに済みます。HTTP/3 が TCP から QUIC に移ったのはこのためです。各ストリームが自分のオフセットを持つので、受け手はバイトがそろったストリームから渡せます。簡略化しています。応答はストリームの順に 1 つずつ送るとしました。実際のサーバーは応答を混ぜて送るので、接続全体で 1 つの順番なら、もっと多くが止まります。`,
    },
  };
}
