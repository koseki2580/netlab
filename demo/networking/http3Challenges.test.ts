/**
 * TC-2954 / TC-2958: the HTTP/3 lesson's challenges (REQ-449) and their
 * estimates (REQ-450) come from the HTTP/3 model's run for the stream the
 * learner makes lose a packet.
 */
import { describe, expect, it } from 'vitest';
import { HTTP3_DEFAULT_LOST, http3Challenges, http3Run } from './http3Challenges';

const byId = (lost: bigint | null, id: string) => http3Challenges(lost).find((c) => c.id === id)!;

describe('TC-2954: the HTTP/3 challenges are reached only by the stream the model stalls', () => {
  it('nothing is reached in the initial state (no loss)', () => {
    expect(http3Challenges(null).map((c) => c.reached)).toEqual([false, false]);
  });

  it('stall-c: losing a packet of stream 8 stalls only /c', () => {
    const reached = byId(8n, 'stall-c');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The lost packet belonged to stream 8, which carries /c');
    expect(reached.why.en).toContain('0 (/a), 4 (/b), 12 (/d) completed');
    expect(reached.why.ja).toContain('ストリーム 8 のパケット');
  });

  it('stall-c near miss: the toggle’s default loss (stream 4) stalls /b, not /c', () => {
    expect(byId(HTTP3_DEFAULT_LOST, 'stall-c').reached).toBe(false);
    expect(byId(2n, 'stall-c').reached).toBe(false);
  });

  it('count-complete: any one lost packet leaves three requests complete', () => {
    const reached = byId(HTTP3_DEFAULT_LOST, 'count-complete');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('3 of 4 requests completed; only /b waits');
    expect(reached.why.ja).toContain('4 個のうち 3 個のリクエストが完了し');
  });
});

describe('TC-2958: the HTTP/3 estimates are the model’s stream ID and complete count', () => {
  it('stall-c asks for the stream ID that the model gives /c, the ID of the reaching state', () => {
    const est = byId(null, 'stall-c').estimate!;
    const c = http3Run(null).streams.find((s) => s.path === '/c')!;
    expect(est.value).toBe(Number(c.id));
    expect(est.value).toBe(8);
    expect(byId(BigInt(est.value), 'stall-c').reached).toBe(true);
    expect(est.gap.en).toContain('The model puts /c on stream 8');
  });

  it('count-complete asks for the model’s complete count under one loss', () => {
    const est = byId(null, 'count-complete').estimate!;
    const complete = http3Run(HTTP3_DEFAULT_LOST).streams.filter((s) => s.status === 'complete');
    expect(est.value).toBe(complete.length);
    expect(est.value).toBe(3);
    expect(est.tolerance).toBe(0);
  });
});
