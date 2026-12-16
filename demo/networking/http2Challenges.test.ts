/**
 * TC-2956 / TC-2959: the HTTP/2 lesson's challenges (REQ-449) and the estimate
 * (REQ-450) are judged by the order of the DATA frames and the segment lost.
 */
import { describe, expect, it } from 'vitest';
import { http2Challenges } from './http2Challenges';
import { waitingStreams } from './http2Loss';

const challenge = (id: string, lost: number | null) =>
  http2Challenges(lost).find((c) => c.id === id)!;

describe('TC-2956: the HTTP/2 challenges are reached only by the segment that was lost', () => {
  it('neither is reached before a loss has played', () => {
    expect(http2Challenges(null).map((c) => c.reached)).toEqual([false, false]);
  });

  it('one-waits: only segment 8, the last one sent', () => {
    for (let lost = 1; lost <= 8; lost += 1)
      expect(challenge('one-waits', lost).reached).toBe(lost === 8);
    expect(challenge('one-waits', 8).why.en).toContain('Only stream 7 waits');
    expect(challenge('one-waits', 8).why.ja).toContain('ストリーム 7 だけ');
  });

  it('latest-for-all: only segment 5', () => {
    for (let lost = 1; lost <= 8; lost += 1)
      expect(challenge('latest-for-all', lost).reached).toBe(lost === 5);
  });
});

describe('TC-2959: the estimate is the latest segment that holds back all four', () => {
  it('is 5: losing it holds back four streams and losing the next one only three', () => {
    const est = challenge('latest-for-all', null).estimate!;
    expect(est.value).toBe(5);
    expect(est.tolerance).toBe(0);
    expect(waitingStreams(est.value)).toHaveLength(4);
    expect(waitingStreams(est.value + 1)).toHaveLength(3);
  });
});
