import { useEffect, useState } from 'react';
import { useSimulation } from '../../simulation/SimulationContext';

const CANVAS = '[data-testid="netlab-canvas"]';
const MARKER = '[data-testid="canvas-packet"]';
/** How long a marker that has not started moving is waited for before it is taken as placed. */
const SETTLE_MS = 80;
/** A diagram that draws no marker for the send does not keep the result back longer. */
const NO_MARKER_MS = 1200;
/** Whatever the marker does, the result is not kept back longer than this. */
const HARD_STOP_MS = 15000;

/**
 * Whether the packet of one send is still travelling on the diagram (REQ-591).
 *
 * `run` names the send (null: nothing to wait for). The canvas's packet marker
 * says whether it moves (`data-moving`); this follows it, so a lesson can say
 * "Sending…" and give the verdict once the learner has seen the packet arrive.
 * With no diagram on the page there is nothing to wait for; a marker that never
 * moves (reduced motion) is taken as placed after a moment.
 */
export function usePacketInFlight(run: string | null): boolean {
  const [settled, setSettled] = useState<string | null>(null);

  useEffect(() => {
    if (run === null) {
      setSettled(null);
      return undefined;
    }
    if (typeof document === 'undefined' || !document.querySelector(CANVAS)) {
      setSettled(run);
      return undefined;
    }
    let done = false;
    let sawMoving = false;
    const started = Date.now();
    const finish = () => {
      if (done) return;
      done = true;
      setSettled(run);
    };
    const check = () => {
      if (done) return;
      const marker = document.querySelector(MARKER);
      if (!marker) return;
      if (marker.getAttribute('data-moving') === 'true') {
        sawMoving = true;
        return;
      }
      if (sawMoving || Date.now() - started >= SETTLE_MS) finish();
    };
    const observer = typeof MutationObserver === 'function' ? new MutationObserver(check) : null;
    observer?.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-moving', 'data-at'],
    });
    check();
    const timers = [
      setTimeout(check, SETTLE_MS + 10),
      setTimeout(() => {
        if (!document.querySelector(MARKER)) finish();
      }, NO_MARKER_MS),
      setTimeout(finish, HARD_STOP_MS),
    ];
    return () => {
      done = true;
      observer?.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [run]);

  return run !== null && settled !== run;
}

/**
 * Whether the whole journey of the trace on screen is still travelling: a
 * send nobody has stepped through or picked a hop of yet.
 */
export function useJourneyInFlight(): boolean {
  const { state } = useSimulation();
  const journey = state.currentStep < 0 && state.selectedHop === null;
  return usePacketInFlight(journey ? state.currentTraceId : null);
}
