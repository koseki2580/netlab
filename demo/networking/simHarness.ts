/**
 * The headless harness for simulator-checked challenges (REQ-449), for tests
 * only: it enriches a lesson's topology the way the CLI does, which registers
 * the forwarders as a side effect. Pages must not import this module — the app
 * registers the full layer plugins itself, and loading the CLI runtime first
 * made every page warn that a layer plugin was overwritten.
 */
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { computeStp } from '../../src/layers/l2-datalink/stp/computeStp';
import { SimulationEngine } from '../../src/simulation/SimulationEngine';
import { EMPTY_FAILURE_STATE, type FailureState } from '../../src/types/failure';
import type { InFlightPacket } from '../../src/types/packets';
import type { SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';

/**
 * The topology as the page's engine gets it: `NetlabProvider` adds the
 * spanning tree (port roles and root) that switches forward by. `simHarness`
 * does not, so a spanning-tree lesson's tests pass the topology through this first.
 */
export function withSpanningTree(topology: NetworkTopology): NetworkTopology {
  const stp = computeStp(topology);
  return { ...topology, stpStates: stp.ports, stpRoot: stp.root };
}

// ── Headless harness ─────────────────────────────────────────────────────────

/**
 * A lesson's engine without the page: the topology enriched as the CLI does,
 * a failure state, and sends made under it. Toggling a link re-sends the last
 * packet, as the page's `SimulationProvider autoRecompute` does.
 */
export function simHarness(lessonTopology: NetworkTopology) {
  const topology = enrichTopology(lessonTopology);
  const engine = new SimulationEngine(topology, new HookEngine());
  let failure: FailureState = EMPTY_FAILURE_STATE;

  return {
    topology,
    engine,
    state: (): SimulationState => engine.getState(),
    failure: (): FailureState => failure,
    isEdgeDown: (edgeId: string) => failure.downEdgeIds.has(edgeId),
    /** What the page's `useSimulation().sendPacket` does: send under the current failure state. */
    sendPacket: (packet: InFlightPacket) => engine.send(packet, failure),
    /** Cut or restore a link; the last packet, if any, is sent again under the new state. */
    toggleEdge: async (edgeId: string) => {
      const down = new Set(failure.downEdgeIds);
      if (down.has(edgeId)) down.delete(edgeId);
      else down.add(edgeId);
      failure = { ...failure, downEdgeIds: down };
      if (!engine.getLastPacket()) return;
      engine.reset();
      await engine.resend(failure);
    },
  };
}

export type SimHarness = ReturnType<typeof simHarness>;
