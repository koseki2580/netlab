/**
 * TC-2940: the TCP handshake challenges (REQ-449) are reached only by what the
 * simulation engine recorded and how far the learner has played it. The engine
 * runs headless, driven by the lesson's own actions; "play" runs on fake timers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveNodeStates, TCP_HANDSHAKE_DEMO_TOPOLOGY } from '../simulation/TcpHandshakeDemo';
import { simHarness } from './simHarness';
import {
  tcpHandshakeChallenges,
  tcpHandshakeLessonActions,
  tcpHandshakeObservation,
} from './tcpHandshakeChallenges';

function lesson() {
  const harness = simHarness(TCP_HANDSHAKE_DEMO_TOPOLOGY);
  const actions = tcpHandshakeLessonActions(harness.engine);
  const challenges = () => {
    const state = harness.state();
    const ends = deriveNodeStates(
      state.traces,
      state.currentTraceId,
      state.currentStep,
      state.status,
      harness.engine.getTcpConnections().length > 0,
    );
    return tcpHandshakeChallenges(tcpHandshakeObservation(state, harness.topology, ends));
  };
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  /** Press ①, ②, … : play that segment to its end. */
  const play = (index: number) => {
    actions.playSegment(index);
    vi.advanceTimersByTime(60_000);
  };
  return { ...actions, challenges, byId, play };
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
