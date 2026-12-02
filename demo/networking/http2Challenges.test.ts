/**
 * TC-2956 / TC-2959: the HTTP/2 lesson's challenge (REQ-449) and its estimate
 * (REQ-450) come from the HTTP/2 model's run for the loss toggle.
 */
import { describe, expect, it } from 'vitest';
import { http2Challenges, http2Run } from './http2Challenges';

const challenge = (loss: boolean) => http2Challenges(loss).find((c) => c.id === 'count-stalled')!;

describe('TC-2956: the HTTP/2 challenge is reached only by losing a TCP segment', () => {
  it('is not reached in the initial state (no loss)', () => {
    expect(challenge(false).reached).toBe(false);
  });

  it('is reached with the loss on, and the why carries the model’s stalled streams', () => {
    const reached = challenge(true);
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('4 of 4 streams stalled (streams 1, 3, 5, 7)');
    expect(reached.why.ja).toContain('4 本のうち 4 本（ストリーム 1・3・5・7）');
  });
});

describe('TC-2959: the HTTP/2 estimate is the number of streams the model stalls', () => {
  it('the estimate value equals the model’s stalled count in the reaching state', () => {
    const est = challenge(false).estimate!;
    const stalled = http2Run(true).streams.filter((s) => s.status === 'stalled').length;
    expect(est.value).toBe(stalled);
    expect(est.value).toBe(4);
    expect(est.tolerance).toBe(0);
    expect(est.gap.en).toContain('The model stalls 4 of 4');
  });
});
