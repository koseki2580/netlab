/**
 * Challenge for the HTTP/2 lesson (REQ-449, estimate per REQ-450): the
 * learner commits to how many streams one lost TCP segment stops, then loses
 * one; both the goal and the number come from the HTTP/2 model's run.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  Http2Orchestrator,
  type Http2Run,
} from '../../src/layers/l7-application/h2/Http2Orchestrator';

/** The four requests the lesson sends. */
export const HTTP2_PATHS = ['/a', '/b', '/c', '/d'] as const;

/** The run the page shows: the four requests on one TCP connection, with or without a lost segment. */
export function http2Run(transportLoss: boolean): Http2Run {
  return new Http2Orchestrator().runMultiplexedRequests(HTTP2_PATHS, { transportLoss });
}

const stalledIds = (run: Http2Run) =>
  run.streams.filter((stream) => stream.status === 'stalled').map((stream) => stream.id);

export function http2Challenges(transportLoss: boolean): Challenge[] {
  const run = http2Run(transportLoss);
  const stalled = stalledIds(run);
  // The model's count of stalled streams when one TCP segment is lost.
  const stalledUnderLoss = stalledIds(http2Run(true)).length;
  const reached = transportLoss && stalled.length > 0;

  return [
    {
      id: 'count-stalled',
      goal: {
        en: 'Lose one TCP segment, and find how many of the four streams stall.',
        ja: 'TCP のセグメントを 1 つ失わせて、4 本のストリームのうち何本が止まるか確かめてください。',
      },
      hint: {
        en: 'The segment carried one stream’s data. But in what order does TCP hand the bytes behind it to HTTP/2?',
        ja: 'そのセグメントが運んでいたのは 1 本のストリームのデータです。では TCP は、その後ろのバイトをどんな順番で HTTP/2 に渡すでしょうか？',
      },
      reached,
      why: {
        en: `${stalled.length} of ${run.streams.length} streams stalled (streams ${stalled.join(', ')}), though the lost segment held data of only one. All four share one TCP connection, and TCP hands bytes to HTTP/2 strictly in order, so every byte after the gap — whichever stream it belongs to — waits for the resend.`,
        ja: `失われたセグメントのデータは 1 本分だけなのに、${run.streams.length} 本のうち ${stalled.length} 本（ストリーム ${stalled.join('・')}）が止まりました。4 本は 1 本の TCP 接続を共有していて、TCP はバイトを必ず順番どおりに HTTP/2 へ渡すので、穴より後ろのバイトは、どのストリームのものでも再送を待つことになります。`,
      },
      // A count of streams: exact, with no error to allow for.
      estimate: {
        question: {
          en: 'How many of the four streams stall when one TCP segment is lost?',
          ja: 'TCP のセグメントが 1 つ失われたとき、4 本のストリームのうち何本が止まるでしょうか？',
        },
        unit: { en: 'streams', ja: '本' },
        value: stalledUnderLoss,
        tolerance: 0,
        // RFC 9114 §1 (HTTP/2's limitation that HTTP/3 addresses): a loss on
        // the shared TCP connection blocks all of its streams.
        gap: {
          en: `The model stalls ${stalledUnderLoss} of ${HTTP2_PATHS.length}. Streams are separate only inside HTTP/2; underneath they are one TCP byte stream, delivered in order, so a gap stops everything behind it, not just the stream it belonged to (head-of-line blocking).`,
          ja: `モデルでは ${HTTP2_PATHS.length} 本のうち ${stalledUnderLoss} 本が止まります。ストリームが分かれているのは HTTP/2 の中だけで、その下では 1 本の TCP のバイト列として順番どおりに届きます。そのため穴は、それが属するストリームだけでなく、後ろのものすべてを止めます（先頭ブロッキング）。`,
        },
      },
    },
  ];
}
