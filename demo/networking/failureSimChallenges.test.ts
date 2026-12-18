/**
 * TC-2878: the failure-injection lesson's challenges (REQ-449) are reached only
 * by what the simulation engine did with the Client's request under the
 * learner's failures. The engine runs headless, sent to the way the page sends.
 */
import { describe, expect, it, vi } from 'vitest';
import { enrichTopology } from '../../src/cli/runtime';
import { HookEngine } from '../../src/hooks/HookEngine';
import { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { SimulationWorkerEvent } from '../../src/simulation/worker/protocol';
import type { WorkerLike } from '../../src/simulation/worker/WorkerEngine';
import { SimulationWorkerRuntime } from '../../src/simulation/worker/worker-engine-impl';
import { EMPTY_FAILURE_STATE } from '../../src/types/failure';
import type { SimulationState } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  FAILURE_SIM_DEMO_TOPOLOGY,
  FAILURE_SIM_ENGINE_OPTIONS,
} from '../simulation/FailureSimDemo';
import {
  failureAnswer,
  failureLessonActions,
  failureObservation,
  failureSimChallenges,
  failureWhy,
} from './failureSimChallenges';
import { simHarness } from './simHarness';

/** The simulation worker, run in this process, as a browser runs it in a Worker. */
class InProcessWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<SimulationWorkerEvent>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  private readonly runtime = new SimulationWorkerRuntime((event) => {
    this.onmessage?.({ data: event } as MessageEvent<SimulationWorkerEvent>);
  });

  postMessage(message: unknown): void {
    void this.runtime.handle(message);
  }

  terminate(): void {}
}

/** The lesson with its send and its link toggles. */
function lesson() {
  const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
  const challenges = () =>
    failureSimChallenges(failureObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    challenges,
    byId,
    cut: harness.toggleEdge,
    ...failureLessonActions(harness.topology, harness.sendPacket),
  };
}

describe('TC-2878: the failure challenges are reached only by what the engine did under the learner’s failures', () => {
  it('none is reached before the request is sent, nor by the request with nothing cut', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['reroute', false],
      ['loop', false],
      ['router-no-route', false],
    ]);
    await scene.send();
    expect(scene.challenges().every((c) => !c.reached)).toBe(true);
  });

  it('reroute: cutting R-1 ↔ R-2 delivers by R-1’s fallback route; cutting the unused R-1 ↔ R-3 does not', async () => {
    const unused = lesson();
    await unused.send();
    await unused.cut('e3');
    expect(unused.byId('reroute').reached).toBe(false);

    const scene = lesson();
    await scene.send();
    await scene.cut('e2');
    const reached = scene.byId('reroute');
    expect(reached.reached).toBe(true);
    // R-1's decision from the engine: the /24 it gave up and the default route it used.
    expect(reached.why.en).toContain('203.0.113.0/24 via 172.16.0.2');
    expect(reached.why.en).toContain('0.0.0.0/0 via 172.17.0.2');
    expect(reached.why.en).toContain('Client → R-1 → R-3 → Server');
    expect(reached.why.ja).toContain('0.0.0.0/0 via 172.17.0.2');
  });

  it('reroute, as in the browser: the page’s engine, built where a Worker exists, sends the request again when R-1 ↔ R-2 is cut', async () => {
    // In a browser the provider's engine would run in a worker unless the page asks for the
    // main thread; the worker engine keeps no last packet, so a cut sent nothing again.
    const engine = new SimulationEngine(
      enrichTopology(FAILURE_SIM_DEMO_TOPOLOGY),
      new HookEngine(),
      {
        ...FAILURE_SIM_ENGINE_OPTIONS,
        createWorker: () => new InProcessWorker(),
      },
    );
    const topology = engine.getTopology();
    await failureLessonActions(topology, (packet) => engine.send(packet)).send();
    // What SimulationProvider autoRecompute does when a link is toggled.
    const failure = { ...EMPTY_FAILURE_STATE, downEdgeIds: new Set(['e2']) };
    if (engine.getLastPacket()) {
      engine.reset();
      await engine.resend(failure);
    }
    const reached = failureSimChallenges(failureObservation(engine.getState(), topology)).find(
      (c) => c.id === 'reroute',
    )!;
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('0.0.0.0/0 via 172.17.0.2');
  });

  it('reroute, when the sends fall in one millisecond: the newest trace is the one read', async () => {
    // The engine names a resent packet `pkt-<ms>`; two sends in one millisecond share that id.
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    try {
      const scene = lesson();
      await scene.send();
      await scene.cut('e2');
      expect(scene.byId('reroute').reached).toBe(true);
      await scene.cut('e3');
      expect(scene.byId('router-no-route').reached).toBe(true);
    } finally {
      now.mockRestore();
    }
  });

  it('loop: cutting R-2 ↔ Server bounces the request between R-1 and R-2 until the TTL runs out', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e4');
    const reached = scene.byId('loop');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R-1 ⇄ R-2');
    // R-2's fallback, back towards R-1, and the TTL the request started with.
    expect(reached.why.en).toContain('0.0.0.0/0 via 172.16.0.1');
    expect(reached.why.en).toContain('started at 64');
    expect(reached.why.ja).toContain('R-1 ⇄ R-2');
  });

  it('loop is not reached by a cut that reroutes instead', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e2');
    expect(scene.byId('loop').reached).toBe(false);
  });

  it('router-no-route: with both of R-1’s links on the way cut, R-1 has no route and says so', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e2');
    expect(scene.byId('router-no-route').reached).toBe(false);
    await scene.cut('e3');
    const reached = scene.byId('router-no-route');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R-1 had 2 routes');
    expect(reached.why.en).toContain('203.0.113.0/24 via 172.16.0.2, 0.0.0.0/0 via 172.17.0.2');
    expect(reached.why.en).toContain('from 10.0.0.1');
    expect(reached.why.ja).toContain('R-1 には 203.0.113.10 に合う経路が 2 つ');
  });

  it('router-no-route is not reached when the Client itself has no way out', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e1');
    expect(scene.byId('router-no-route').reached).toBe(false);
  });
});

describe('TC-3038: the failure whys name only routers in the loop and say why a default route is chosen', () => {
  it('loop: the why names the two routers, not the Client', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e4');
    const why = scene.byId('loop').why;
    expect(why.en).toContain('went R-1 ⇄ R-2 and back');
    expect(why.en).not.toContain('Client ⇄');
    expect(why.ja).toContain('リクエストは R-1 ⇄ R-2 を行き来し');
  });

  it('reroute: the default route is chosen as the longest match left, not as a route kept for failures', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e2');
    const why = scene.byId('reroute').why;
    expect(why.ja).toContain(
      '残った中でいちばん長く一致する 0.0.0.0/0 via 172.17.0.2 が選ばれます',
    );
    expect(why.ja).not.toContain('範囲の狭い経路が使えないときだけ使われます');
    expect(why.en).toContain('the longest matching prefix it can still use');
  });

  it('router-no-route: the Japanese why lists the routes with 、', async () => {
    const scene = lesson();
    await scene.send();
    await scene.cut('e2');
    await scene.cut('e3');
    expect(scene.byId('router-no-route').why.ja).toContain(
      '（203.0.113.0/24 via 172.16.0.2、0.0.0.0/0 via 172.17.0.2）',
    );
  });
});

describe('TC-3644: the failure lesson’s prediction is answered by the request’s trace', () => {
  const read = (scene: { state: () => SimulationState; topology: NetworkTopology }) => {
    const observation = failureObservation(scene.state(), scene.topology);
    return { answer: failureAnswer(observation), why: failureWhy(observation) };
  };
  it('nothing cut: via R-2; R-1 ↔ R-2 cut: via R-3; R-2 ↔ Server cut: a loop', async () => {
    for (const [edge, answer, words] of [
      [null, 'via-r2', 'longer match'],
      ['e2', 'via-r3', 'could not be used'],
      ['e4', 'loop', 'TTL reached 0'],
    ] as const) {
      const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
      if (edge) await harness.toggleEdge(edge);
      await failureLessonActions(harness.topology, harness.sendPacket).send();
      const seen = read({ state: harness.state, topology: harness.topology });
      expect(seen.answer).toBe(answer);
      expect(seen.why?.en).toContain(words);
    }
  });
  it('R-2 switched off: dropped, and the lesson says the static route did not notice', async () => {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    await failureLessonActions(harness.topology, (packet) =>
      harness.engine.send(packet, {
        ...harness.failure(),
        downNodeIds: new Set(['router-2']),
      }),
    ).send();
    const seen = read({ state: harness.state, topology: harness.topology });
    expect(seen.answer).toBe('dropped');
    expect(seen.why?.en).toContain('A static route does not notice');
    expect(seen.why?.ja).toContain('静的ルートは');
  });
});

describe('TC-3767: a device switched off answers no ARP, and the failure lesson says what happened', () => {
  const read = (harness: ReturnType<typeof simHarness>) => {
    const observation = failureObservation(harness.state(), harness.topology);
    return { answer: failureAnswer(observation), why: failureWhy(observation) };
  };
  const sendWith = async (harness: ReturnType<typeof simHarness>, off: string | null) =>
    failureLessonActions(harness.topology, (packet) =>
      harness.engine.send(packet, {
        ...harness.failure(),
        downNodeIds: new Set(off ? [off] : []),
      }),
    ).send();

  it('R-2 off on the first send: R-1 asks for 172.16.0.2, gets no answer, drops it and tells the Client', async () => {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    await sendWith(harness, 'router-2');
    const seen = read(harness);
    expect(seen.answer).toBe('dropped');
    expect(seen.why?.en).toContain('R-1 asked by ARP for 172.16.0.2 (R-2)');
    expect(seen.why?.en).toContain('nobody answered');
    expect(seen.why?.en).toContain('host unreachable');
    expect(seen.why?.en).toContain('A static route does not notice');
    expect(seen.why?.ja).toContain('172.16.0.2（R-2）');
  });
  it('R-2 off after a send with nothing cut: R-1 still has R-2’s MAC, asks nothing, and it is lost at R-2', async () => {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    await sendWith(harness, null);
    await sendWith(harness, 'router-2');
    const seen = read(harness);
    expect(seen.answer).toBe('dropped');
    expect(seen.why?.en).toContain('It was lost at R-2, which is off');
    expect(seen.why?.en).toContain('R-1 still had R-2’s MAC address');
    expect(seen.why?.ja).toContain('MAC アドレス');
  });
  it('R-1 off: the Client asks for its gateway 10.0.0.1, gets no answer, and the request never leaves it', async () => {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    await sendWith(harness, 'router-1');
    const seen = read(harness);
    expect(seen.answer).toBe('dropped');
    expect(seen.why?.en).toContain('Client asked by ARP for 10.0.0.1 (R-1)');
    expect(seen.why?.en).toContain('never left the Client');
  });
  it('the Server off: R-2 asks for the Server itself; no route can help', async () => {
    const harness = simHarness(FAILURE_SIM_DEMO_TOPOLOGY);
    await sendWith(harness, 'server-1');
    const seen = read(harness);
    expect(seen.answer).toBe('dropped');
    expect(seen.why?.en).toContain('R-2 asked by ARP for 203.0.113.10 (Server)');
    expect(seen.why?.en).toContain('No route can help');
  });
});
