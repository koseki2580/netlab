import { useEffect, useState } from 'react';
import { useSimulation } from '../../simulation/SimulationContext';
import type { PacketHop, PacketTrace, SimulationState } from '../../types/simulation';
import { usePacketInFlight } from './usePacketInFlight';

const MARKER = '[data-testid="canvas-packet"]';

/**
 * How far the packet of the journey on screen has got while it travels
 * (REQ-747): the furthest trace step the canvas marker says it has reached
 * (`data-reached-step`, REQ-749), -1 before it reaches any. Null when nothing
 * travels, so a panel shows the whole trace: at rest, when a hop is stepped to
 * or chosen, or when no diagram draws the packet. Not `enabled`: always null,
 * and nothing is watched.
 */
export function usePacketReach(enabled = true): number | null {
  const { state } = useSimulation();
  return usePacketReachOf(state, enabled);
}

/** `usePacketReach` for a view that may have no simulation (null). */
export function usePacketReachOf(
  state: Pick<SimulationState, 'currentStep' | 'selectedHop' | 'currentTraceId'> | null,
  enabled = true,
): number | null {
  const journey = enabled && state !== null && state.currentStep < 0 && state.selectedHop === null;
  const inFlight = usePacketInFlight(journey ? state.currentTraceId : null);
  const [step, setStep] = useState(-1);

  useEffect(() => {
    if (!inFlight || typeof document === 'undefined') return undefined;
    const read = () => {
      const said = document.querySelector(MARKER)?.getAttribute('data-reached-step');
      const reached = said == null || said === '' ? -1 : Number(said);
      setStep(Number.isFinite(reached) ? reached : -1);
    };
    read();
    if (typeof MutationObserver !== 'function') return undefined;
    const observer = new MutationObserver(read);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-reached-step'],
    });
    return () => observer.disconnect();
  }, [inFlight]);

  return inFlight ? step : null;
}

/**
 * The last step whose links count as travelled (REQ-750): as far as the
 * travelling packet has got, else the hop chosen or stepped to, else the whole
 * rested journey.
 */
export function travelledStepLimit(
  state: Pick<SimulationState, 'currentStep'> & { selectedHop: PacketHop | null },
  reach: number | null,
): number {
  if (reach !== null) return reach;
  if (state.selectedHop) return state.selectedHop.step;
  return state.currentStep >= 0 ? state.currentStep : Number.POSITIVE_INFINITY;
}

/** The links of the trace's hops up to and including step `upTo`, each once, in order. */
export function travelledEdgeIds(trace: Pick<PacketTrace, 'hops'>, upTo: number): string[] {
  const ids: string[] = [];
  for (const hop of trace.hops) {
    if (hop.step > upTo) continue;
    if (hop.activeEdgeId && !ids.includes(hop.activeEdgeId)) ids.push(hop.activeEdgeId);
  }
  return ids;
}
