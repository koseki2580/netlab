/**
 * Challenges for the HTTP/3 lesson (REQ-449, estimates per REQ-450): goals
 * reached by choosing which QUIC stream loses a packet, each checked against
 * the streams the HTTP/3 model reports for that choice.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  Http3Orchestrator,
  type Http3Run,
} from '../../src/layers/l7-application/h3/Http3Orchestrator';

/** The four requests the lesson sends. */
export const HTTP3_PATHS = ['/a', '/b', '/c', '/d'] as const;

/** The stream the lesson's loss toggle hits when no other is chosen. */
export const HTTP3_DEFAULT_LOST = 4n;

/** The run the page shows: the four requests, with a packet of `lost` (if any) lost. */
export function http3Run(lost: bigint | null): Http3Run {
  return new Http3Orchestrator().runRequests(
    HTTP3_PATHS,
    lost === null ? {} : { lostStreamId: lost },
  );
}

const stalledPaths = (run: Http3Run) =>
  run.streams.filter((stream) => stream.status === 'stalled').map((stream) => stream.path);

/** The stream ID the model gives a path (RFC 9000 §2.1: client bidi streams are 0, 4, 8, …). */
const streamIdOf = (path: string) =>
  Number(http3Run(null).streams.find((stream) => stream.path === path)?.id ?? -1);

const TARGET = '/c';

export function http3Challenges(lost: bigint | null): Challenge[] {
  const run = http3Run(lost);
  const stalled = stalledPaths(run);
  const complete = run.streams.filter((stream) => stream.status === 'complete');
  const targetId = streamIdOf(TARGET);
  // The model's count of complete streams when one stream loses a packet.
  const completeUnderLoss = http3Run(HTTP3_DEFAULT_LOST).streams.filter(
    (stream) => stream.status === 'complete',
  ).length;
  const onlyTarget = stalled.length === 1 && stalled[0] === TARGET;
  const oneLost = lost !== null && stalled.length > 0;

  return [
    {
      id: 'stall-c',
      goal: {
        en: `Make the request for ${TARGET} the only one that stalls.`,
        ja: `${TARGET} へのリクエストだけが止まるようにしてください。`,
      },
      hint: {
        en: 'A lost packet holds up only the stream it belonged to. Which stream ID does the third request a client opens get?',
        ja: '失われたパケットが止めるのは、それが属していたストリームだけです。クライアントが 3 番目に開くリクエストには、どのストリーム ID が付くでしょうか？',
      },
      reached: onlyTarget,
      why: {
        en: `The lost packet belonged to stream ${targetId}, which carries ${TARGET}, so QUIC held back only that stream while it waits for the resend; ${complete.map((s) => `${String(s.id)} (${s.path})`).join(', ')} completed. The third request is stream ${targetId} because a client’s request streams have IDs whose two low bits are 00: 0, 4, 8, 12.`,
        ja: `失われたのは ${TARGET} を運ぶストリーム ${targetId} のパケットなので、QUIC は再送を待つあいだそのストリームだけを止めました。${complete.map((s) => `${String(s.id)}（${s.path}）`).join('、')} は完了しています。3 番目のリクエストがストリーム ${targetId} なのは、クライアントのリクエスト用ストリームの ID は下位 2 ビットが 00 で、0・4・8・12 と進むからです。`,
      },
      // An exact ID: a correct reading of RFC 9000 §2.1 gives it with no error.
      estimate: {
        question: {
          en: `Which stream ID carries the request for ${TARGET}?`,
          ja: `${TARGET} へのリクエストを運ぶのは、どのストリーム ID でしょうか？`,
        },
        unit: { en: '(stream ID)', ja: '（ストリーム ID）' },
        value: targetId,
        tolerance: 0,
        gap: {
          en: `The model puts ${TARGET} on stream ${targetId}. The two low bits of a QUIC stream ID say who opened it and in which direction (RFC 9000 §2.1); a client’s two-way streams end in 00, so the requests go 0, 4, 8, 12 — not 0, 1, 2 as a plain count, nor HTTP/2’s odd 1, 3, 5.`,
          ja: `モデルでは ${TARGET} はストリーム ${targetId} です。QUIC のストリーム ID の下位 2 ビットは、だれが開いたか、どちら向きかを表します（RFC 9000 §2.1）。クライアントの双方向ストリームは 00 で終わるので、リクエストは 0・4・8・12 と進みます。ただ数えた 0・1・2 でも、HTTP/2 の奇数 1・3・5 でもありません。`,
        },
      },
    },
    {
      id: 'count-complete',
      goal: {
        en: 'Lose one packet, and find how many of the four requests still complete.',
        ja: 'パケットを 1 つ失わせて、4 つのリクエストのうちいくつが完了するか確かめてください。',
      },
      hint: {
        en: 'Does QUIC make every stream wait for a resend, or only one?',
        ja: 'QUIC は再送を、すべてのストリームに待たせるでしょうか？ それとも 1 本だけでしょうか？',
      },
      reached: oneLost,
      why: {
        en: `${complete.length} of ${run.streams.length} requests completed; only ${stalled.join(', ')} waits for the lost data. QUIC orders data per stream, not for the whole connection, so a gap in one stream does not hold back the others.`,
        ja: `${run.streams.length} 個のうち ${complete.length} 個のリクエストが完了し、失われたデータを待つのは ${stalled.join('、')} だけです。QUIC はデータの順番を接続全体ではなくストリームごとに守るので、1 本の穴がほかを止めることはありません。`,
      },
      // A count of streams: exact, with no error to allow for.
      estimate: {
        question: {
          en: 'How many of the four requests complete when one packet is lost?',
          ja: 'パケットが 1 つ失われたとき、4 つのリクエストのうちいくつが完了するでしょうか？',
        },
        unit: { en: 'requests', ja: '個' },
        value: completeUnderLoss,
        tolerance: 0,
        gap: {
          en: `The model completes ${completeUnderLoss} of ${HTTP3_PATHS.length}. Over TCP (HTTP/2) one lost segment stalls every stream, because TCP hands on bytes only in order; QUIC numbers each stream’s data on its own (RFC 9000 §2.2), so only the stream that lost the packet waits.`,
          ja: `モデルでは ${HTTP3_PATHS.length} 個のうち ${completeUnderLoss} 個が完了します。TCP（HTTP/2）ではバイトを順番どおりにしか渡さないので、1 つのセグメントの損失で全ストリームが止まります。QUIC は各ストリームのデータに別々に番号を付ける（RFC 9000 §2.2）ので、待つのはパケットを失ったストリームだけです。`,
        },
      },
    },
  ];
}
