import { useCallback, useEffect, useState } from 'react';
import { useSimulation } from '../../src/simulation/SimulationContext';
import type { SimulationState } from '../../src/types/simulation';

/**
 * Playing a lesson's recorded traces one after another (REQ-520, REQ-521).
 *
 * The engine runs a whole exchange the moment a lesson's button is pressed and
 * records each message as its own trace. Shown at once, the lesson's panel
 * stated the end of the exchange while the diagram had drawn one message. A
 * walk plays each trace hop by hop, in the order they were recorded, and the
 * lesson shows what a message produced once that message is delivered.
 */

export type WalkState = Pick<
  SimulationState,
  'traces' | 'currentTraceId' | 'currentStep' | 'status'
>;

/** The trace to play next: the one after the trace on screen, once it has played through. */
export function nextWalkTrace(state: WalkState): string | null {
  if (state.status !== 'done') return null;
  const index = state.traces.findIndex((trace) => trace.packetId === state.currentTraceId);
  if (index < 0) return null;
  return state.traces[index + 1]?.packetId ?? null;
}

/**
 * How many of the traces, from the first, have been delivered on screen: a
 * trace counts once its last hop is shown. With no walk running every trace
 * counts.
 */
export function tracesDelivered(state: WalkState, walking: boolean): number {
  if (!walking) return state.traces.length;
  const index = state.traces.findIndex((trace) => trace.packetId === state.currentTraceId);
  if (index < 0) return 0;
  const hops = state.traces[index]!.hops.length;
  return index + (state.currentStep >= hops - 1 ? 1 : 0);
}

/**
 * A walk over the simulation's traces. `start` plays them from the first;
 * `finish` stops and lets every trace count. `delivered` is how many have
 * arrived on screen.
 */
export function useTraceWalk(intervalMs: number) {
  const { engine, state } = useSimulation();
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    if (!walking || state.status !== 'done') return;
    const next = nextWalkTrace(state);
    if (next) {
      engine.selectTrace(next);
      engine.play(intervalMs);
    } else {
      setWalking(false);
    }
  }, [walking, state, engine, intervalMs]);

  const start = useCallback(() => {
    const first = engine.getState().traces[0];
    if (!first) return;
    setWalking(true);
    engine.selectTrace(first.packetId);
    engine.play(intervalMs);
  }, [engine, intervalMs]);

  const finish = useCallback(() => {
    engine.pause();
    setWalking(false);
  }, [engine]);

  return { walking, delivered: tracesDelivered(state, walking), start, finish };
}
