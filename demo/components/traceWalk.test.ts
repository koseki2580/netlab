/**
 * TC-3270: a lesson that plays several recorded traces one after another
 * (REQ-520, REQ-521) moves on to the next trace once the one on screen has
 * played through, and counts a trace as delivered only once its last hop is on
 * screen; with no walk running every trace counts.
 */
import { describe, expect, it } from 'vitest';
import type { PacketTrace } from '../../src/types/simulation';
import { nextWalkTrace, tracesDelivered, type WalkState } from './traceWalk';

const trace = (packetId: string, hops: number) =>
  ({ packetId, hops: Array.from({ length: hops }, () => ({})) }) as unknown as PacketTrace;

const TRACES = [trace('a', 3), trace('b', 4), trace('c', 2)];

const at = (
  currentTraceId: string | null,
  currentStep: number,
  status: WalkState['status'] = 'running',
): WalkState => ({ traces: TRACES, currentTraceId, currentStep, status });

describe('TC-3270: walking recorded traces in order', () => {
  it('moves on to the trace after the one on screen once it has played through', () => {
    expect(nextWalkTrace(at('a', 2, 'done'))).toBe('b');
    expect(nextWalkTrace(at('b', 3, 'done'))).toBe('c');
  });

  it('does not move on while the trace on screen is still playing, nor after the last', () => {
    expect(nextWalkTrace(at('a', 1, 'running'))).toBeNull();
    expect(nextWalkTrace(at('c', 1, 'done'))).toBeNull();
  });

  it('counts a trace as delivered only once its last hop is on screen', () => {
    expect(tracesDelivered(at('a', -1), true)).toBe(0);
    expect(tracesDelivered(at('a', 1), true)).toBe(0);
    expect(tracesDelivered(at('a', 2, 'done'), true)).toBe(1);
    expect(tracesDelivered(at('b', 0), true)).toBe(1);
    expect(tracesDelivered(at('c', 1, 'done'), true)).toBe(3);
  });

  it('counts every trace when no walk is running', () => {
    expect(tracesDelivered(at('a', -1, 'paused'), false)).toBe(3);
  });
});
