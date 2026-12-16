/**
 * TC-3563: which HTTP/2 streams one lost TCP segment holds back (REQ-651). The
 * order of the segments is the HTTP/2 model's own order of DATA frames.
 */
import { describe, expect, it } from 'vitest';
import { H2_SEGMENTS, H2_STREAMS, PLAY_END, playAt, waitingStreams } from './http2Loss';

describe('TC-3563: the streams that wait are those with data at or behind the gap', () => {
  it('eight DATA segments, the streams taking turns', () => {
    expect(H2_SEGMENTS.map((s) => s.streamId)).toEqual([1, 3, 5, 7, 1, 3, 5, 7]);
    expect(H2_SEGMENTS.filter((s) => s.last).map((s) => s.number)).toEqual([5, 6, 7, 8]);
  });

  it.each([
    [1, [1, 3, 5, 7]],
    [2, [1, 3, 5, 7]],
    [3, [1, 3, 5, 7]],
    [4, [1, 3, 5, 7]],
    [5, [1, 3, 5, 7]],
    [6, [3, 5, 7]],
    [7, [5, 7]],
    [8, [7]],
  ])('losing segment %i holds back streams %j', (lost, streams) => {
    expect(waitingStreams(lost)).toEqual(streams);
  });

  it('while the gap is open TCP holds what arrived behind it; the resend lets everything through', () => {
    const open = playAt(7, 8);
    expect(open.segments.map((s) => s.state)).toEqual([...Array(6).fill('handed'), 'lost', 'held']);
    expect(open.streams.map((s) => s.state)).toEqual([
      'complete',
      'complete',
      'waiting',
      'waiting',
    ]);
    const end = playAt(7, PLAY_END);
    expect(end.segments.every((s) => s.state === 'handed')).toBe(true);
    expect(end.streams.map((s) => s.state)).toEqual(Array(4).fill('complete'));
    expect(end.streams.map((s) => s.waited)).toEqual([false, false, true, true]);
  });

  it('nothing has arrived at the start', () => {
    const start = playAt(3, 0);
    expect(start.segments.every((s) => s.state === 'not-sent')).toBe(true);
    expect(start.streams.every((s) => s.state === 'not-sent' && !s.waited)).toBe(true);
    expect(H2_STREAMS).toHaveLength(4);
  });
});
