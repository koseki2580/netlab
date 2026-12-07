/**
 * TC-2940: the TCP handshake challenges (REQ-449) are reached only by what the
 * simulation engine recorded and how far the learner has played it. The engine
 * runs headless, driven by the lesson's own actions; "play" runs on fake timers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimulationState } from '../../src/types/simulation';
import {
  deriveNodeStates,
  TCP_HANDSHAKE_DEMO_TOPOLOGY,
  tcpArpNote,
  tcpTeardownArpNote,
} from '../simulation/TcpHandshakeDemo';
import { arpAsks } from './simChallengeKit';
import { simHarness } from './simHarness';
import {
  tcpHandshakeChallenges,
  tcpHandshakeLessonActions,
  tcpHandshakeObservation,
} from './tcpHandshakeChallenges';

function lesson() {
  const harness = simHarness(TCP_HANDSHAKE_DEMO_TOPOLOGY);
  const actions = tcpHandshakeLessonActions(harness.engine);
  const challengesAt = (state: SimulationState) => {
    const ends = deriveNodeStates(
      state.traces,
      state.currentTraceId,
      state.currentStep,
      state.status,
      harness.engine.getTcpConnections().length > 0,
    );
    return tcpHandshakeChallenges(tcpHandshakeObservation(state, harness.topology, ends));
  };
  const challenges = () => challengesAt(harness.state());
  /** The ids of the challenges reached at any state the engine notifies while `run` runs. */
  const reachedWhile = async (run: () => unknown) => {
    const seen = new Set<string>();
    const unsubscribe = harness.engine.subscribe((state) => {
      challengesAt(state)
        .filter((c) => c.reached)
        .forEach((c) => seen.add(c.id));
    });
    await run();
    unsubscribe();
    return [...seen];
  };
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  /** Press ①, ②, … : play that segment to its end. */
  const play = (index: number) => {
    actions.playSegment(index);
    vi.advanceTimersByTime(60_000);
  };
  return { ...actions, harness, challenges, byId, play, reachedWhile };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TC-2940: the handshake challenges are reached only by what the engine recorded and the step on screen', () => {
  it('none is reached before anything is sent, nor right after the connection is recorded', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['half-open', false],
      ['time-wait', false],
    ]);
    await scene.connect();
    expect(scene.challenges().map((c) => c.reached)).toEqual([false, false]);
  });

  it('half-open: playing the SYN alone leaves the Server SYN_RECEIVED and the Client SYN_SENT', async () => {
    const scene = lesson();
    await scene.connect();
    scene.play(0);
    const reached = scene.byId('half-open');
    expect(reached.reached).toBe(true);
    // From the engine's SYN trace: its ports, its step count and its two ARP questions (Client → Router, Router → Server).
    expect(reached.why.en).toContain('port 12345 → 80');
    expect(reached.why.en).toContain('in 8 steps, 2 of them ARP questions');
    expect(reached.why.ja).toContain('8 ステップ');
  });

  it('half-open near miss: once the SYN-ACK has reached the Client too, it is ESTABLISHED', async () => {
    const scene = lesson();
    await scene.connect();
    scene.play(0);
    scene.play(1);
    expect(scene.byId('half-open').reached).toBe(false);
  });

  it('time-wait: the Client closes first and waits once the Server’s FIN has reached it', async () => {
    const scene = lesson();
    await scene.connect();
    [0, 1, 2].forEach(scene.play);
    await scene.disconnect();
    scene.play(0);
    scene.play(1);
    // Near miss: the Client's FIN and the Server's ACK only — FIN_WAIT_2, not yet waiting.
    expect(scene.byId('time-wait').reached).toBe(false);
    scene.play(2);
    const reached = scene.byId('time-wait');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Client sent the first FIN');
    expect(reached.why.en).toContain('4 messages: FIN → ACK → FIN → ACK');
    expect(reached.why.ja).toContain('FIN → ACK → FIN → ACK の 4 回');
  });
});

describe('TC-3170: a goal is reached only on the settled step shown, not on a state passed through', () => {
  it('playing ② straight after connecting never reaches half-open, at any state the engine notifies', async () => {
    const scene = lesson();
    await scene.connect();
    expect(await scene.reachedWhile(() => scene.play(1))).toEqual([]);
    // Where ② comes to rest: the Client has the SYN-ACK, the Server still waits for the ACK.
    expect(scene.byId('half-open').reached).toBe(false);
  });

  it('disconnecting never reaches time-wait while the close is recorded; ③ (the Server’s FIN) does', async () => {
    const scene = lesson();
    await scene.connect();
    [0, 1, 2].forEach(scene.play);
    expect(await scene.reachedWhile(() => scene.disconnect())).toEqual([]);
    expect(await scene.reachedWhile(() => scene.play(0))).toEqual([]);
    expect(await scene.reachedWhile(() => scene.play(1))).toEqual([]);
    expect(await scene.reachedWhile(() => scene.play(2))).toEqual(['time-wait']);
    expect(scene.byId('time-wait').reached).toBe(true);
  });
});

describe('TC-3174: the ARP note for the close says what the recorded close does', () => {
  it('the first FIN asks on both links again; the ACK, FIN and ACK after it do not', async () => {
    const scene = lesson();
    await scene.connect();
    [0, 1, 2].forEach(scene.play);
    await scene.disconnect();
    const close = scene.harness.state().traces;
    expect(close.map((trace) => trace.label)).toEqual(['TCP FIN', 'TCP ACK', 'TCP FIN', 'TCP ACK']);
    expect(close.map((trace) => arpAsks(trace).length)).toEqual([2, 0, 0, 0]);
    expect(tcpTeardownArpNote.en).toContain('the first FIN asks again on both links');
    expect(tcpTeardownArpNote.en).toContain('the ACK, FIN and ACK after it do not');
    expect(tcpTeardownArpNote.ja).toContain('最初の FIN で両方の区間をもう一度尋ねます');
    expect(tcpTeardownArpNote.en).not.toEqual(tcpArpNote.en);
  });
});
