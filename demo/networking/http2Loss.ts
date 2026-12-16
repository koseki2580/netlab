/**
 * One lost TCP segment under HTTP/2 (REQ-651). The DATA frames go out in the
 * HTTP/2 model's order, one frame to a segment; TCP hands bytes to HTTP/2 only
 * in order, so what arrives behind the gap is held until the resend.
 */
import { Http2Orchestrator } from '../../src/layers/l7-application/h2/Http2Orchestrator';

export interface H2Segment {
  /** 1 to 8, in the order they are sent. */
  readonly number: number;
  readonly streamId: number;
  readonly path: string;
  /** The stream's last DATA frame (END_STREAM): with it the response is whole. */
  readonly last: boolean;
}

/** The four requests the lesson sends. */
const HTTP2_PATHS = ['/a', '/b', '/c', '/d'] as const;

const run = new Http2Orchestrator().runMultiplexedRequests(HTTP2_PATHS);

export const H2_STREAMS = run.streams.map(({ id, path }) => ({ id, path }));

export const H2_SEGMENTS: readonly H2Segment[] = run.frames
  .filter((frame) => frame.kind === 'DATA')
  .map((frame, index, all) => ({
    number: index + 1,
    streamId: frame.streamId,
    path: H2_STREAMS.find((stream) => stream.id === frame.streamId)!.path,
    last: !all.slice(index + 1).some((later) => later.streamId === frame.streamId),
  }));

/** The step at which the resent segment has arrived: one per segment, then the resend. */
export const PLAY_END = H2_SEGMENTS.length + 1;

/** The streams with data in the lost segment or behind it. */
export function waitingStreams(lost: number): number[] {
  return H2_STREAMS.filter((stream) =>
    H2_SEGMENTS.some((segment) => segment.streamId === stream.id && segment.number >= lost),
  ).map((stream) => stream.id);
}

export type SegmentState = 'not-sent' | 'handed' | 'lost' | 'held';
export type StreamState = 'not-sent' | 'receiving' | 'waiting' | 'complete';

/** The connection once `step` segments have been sent; at PLAY_END the resend has arrived too. */
export function playAt(lost: number, step: number) {
  const resent = step >= PLAY_END;
  const segments = H2_SEGMENTS.map((segment) => {
    const state: SegmentState =
      segment.number > step
        ? 'not-sent'
        : resent || segment.number < lost
          ? 'handed'
          : segment.number === lost
            ? 'lost'
            : 'held';
    return { ...segment, state };
  });
  const streams = H2_STREAMS.map((stream) => {
    const own = segments.filter((segment) => segment.streamId === stream.id);
    const state: StreamState = own.every((s) => s.state === 'handed')
      ? 'complete'
      : own.some((s) => s.state === 'lost' || s.state === 'held')
        ? 'waiting'
        : own.some((s) => s.state === 'handed')
          ? 'receiving'
          : 'not-sent';
    return {
      ...stream,
      state,
      waited:
        step > 0 && state !== 'not-sent' && own.some((s) => s.number >= lost && s.number <= step),
    };
  });
  return { segments, streams };
}
