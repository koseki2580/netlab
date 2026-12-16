/**
 * TC-3290 / TC-3291 / TC-3292: the HTTP/3 lesson's frame order in words, its
 * HTTP/2-over-TCP comparison and its brief, all from the chosen lost stream.
 */
import { describe, expect, it } from 'vitest';
import { http2Comparison, http3Brief, http3FrameSteps, frameStepText } from './http3Transfer';

describe('TC-3290: the frame order reads in words, with the lost frame and its resend marked', () => {
  it('no loss: SETTINGS, then HEADERS and DATA per stream, nothing lost or resent', () => {
    const steps = http3FrameSteps(null);
    expect(steps).toHaveLength(9);
    expect(steps.every((s) => s.kind === 'sent')).toBe(true);
    expect(frameStepText(steps[0]!).en).toBe('SETTINGS on the control stream');
    expect(frameStepText(steps[1]!).en).toBe('Stream 0 (/a): response HEADERS');
    expect(frameStepText(steps[2]!).en).toBe('Stream 0 (/a): response DATA');
    expect(steps.map((s) => frameStepText(s).en).join(' ')).not.toContain('h3:frame');
  });

  it('loss on stream 8: its DATA is marked lost in place and sent again at the end', () => {
    const steps = http3FrameSteps(8n);
    expect(steps).toHaveLength(10);
    const lost = steps.filter((s) => s.kind === 'lost');
    expect(lost).toHaveLength(1);
    expect(lost[0]!.streamId).toBe(8n);
    expect(steps.indexOf(lost[0]!)).toBe(6);
    expect(frameStepText(lost[0]!).en).toBe('Stream 8 (/c): response DATA — packet lost');
    const last = steps[steps.length - 1]!;
    expect(last.kind).toBe('resent');
    expect(frameStepText(last).en).toBe(
      'Stream 8 (/c): response DATA sent again in a new packet (retransmission)',
    );
    expect(frameStepText(last).ja).toContain('ストリーム 8（/c）');
    expect(frameStepText(last).ja).toContain('再送');
  });
});

describe('TC-3291: the HTTP/2-over-TCP column uses one connection-wide order for the same loss', () => {
  it('loss on stream 4 (/b): HTTP/3 stalls only /b, HTTP/2 stalls /b, /c and /d', () => {
    const rows = http2Comparison(4n);
    expect(rows.map((r) => [r.path, r.h3, r.h2])).toEqual([
      ['/a', 'complete', 'complete'],
      ['/b', 'stalled', 'stalled'],
      ['/c', 'complete', 'stalled'],
      ['/d', 'complete', 'stalled'],
    ]);
  });

  it('loss on stream 0 (/a): every request waits under HTTP/2, only /a under HTTP/3', () => {
    const rows = http2Comparison(0n);
    expect(rows.filter((r) => r.h2 === 'stalled')).toHaveLength(4);
    expect(rows.filter((r) => r.h3 === 'stalled').map((r) => r.path)).toEqual(['/a']);
  });

  it('no loss: everything completes in both', () => {
    expect(http2Comparison(null).every((r) => r.h2 === 'complete' && r.h3 === 'complete')).toBe(
      true,
    );
  });
});

describe('TC-3292: the brief speaks of the stream the learner chose', () => {
  it('loss on stream 8 names 8 and /c as waiting and 0, 4 and 12 as completing', () => {
    const brief = http3Brief(8n, true);
    expect(brief.en).toContain('The loss here hits stream 8 (/c)');
    expect(brief.en).toContain('0, 4 and 12');
    expect(brief.en).not.toContain('stream 4;');
    expect(brief.ja).toContain('ストリーム 8（/c）');
    expect(brief.ja).toContain('0・4・12');
  });

  it('no loss chosen: says no packet is lost yet and names no stream as waiting', () => {
    const brief = http3Brief(null, false);
    expect(brief.en).toContain('No packet is lost yet');
    expect(brief.en).not.toContain('The loss here hits');
  });
});

describe('TC-3574: the brief keeps the outcome back until the loss has been run', () => {
  it('before Run it names the lost stream and asks; after Run it says who waits and who completes', () => {
    const before = http3Brief(8n, false);
    expect(before.en).toContain('stream 8 (/c)');
    expect(before.en).not.toMatch(/complete|0, 4 and 12\b.*without/);
    expect(before.ja).toContain('ストリーム 8（/c）');
    expect(before.ja).not.toContain('完了');
    expect(http3Brief(8n, true).en).toContain('0, 4 and 12 complete without waiting');
  });
});
