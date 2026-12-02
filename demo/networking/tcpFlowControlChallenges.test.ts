/**
 * TC-2942: the TCP flow-control challenges (REQ-449) are reached only by what
 * the simulator's TCP did on the learner's run: the window updates it sent and
 * the rounds it took. Each run is the page's own `runFlow` on a headless engine.
 */
import { describe, expect, it } from 'vitest';
import { tcpHandshake } from '../../src/scenarios';
import { runFlow, type ReaderSpeed } from '../simulation/tcpFlowLesson';
import { simHarness } from './simHarness';
import { tcpFlowControlChallenges } from './tcpFlowControlChallenges';

/** One press of "Connect and send" with these settings, as the page does it. */
async function run(speed: ReaderSpeed, mss: number) {
  const harness = simHarness(tcpHandshake.topology);
  return runFlow(harness.engine, harness.topology, mss, speed);
}

const byId = (challenges: ReturnType<typeof tcpFlowControlChallenges>, id: string) =>
  challenges.find((c) => c.id === id)!;

describe('TC-2942: the flow-control challenges are reached only by what the simulator’s TCP did', () => {
  it('none is reached before a run, nor by the run with the lesson’s first settings', async () => {
    expect(tcpFlowControlChallenges(null).map((c) => c.reached)).toEqual([false, false]);
    const first = tcpFlowControlChallenges(await run('stops', 1000));
    expect(first.map((c) => [c.id, c.reached])).toEqual([
      ['several-updates', false],
      ['three-rounds', false],
    ]);
  });

  it('several-updates: a slow reader makes the Server reopen three times; a stopped one, once', async () => {
    const reached = byId(tcpFlowControlChallenges(await run('slow', 1000)), 'several-updates');
    expect(reached.reached).toBe(true);
    // The engine's three updates, each to 1000 B, and the threshold min(4000 ÷ 2, 1000).
    expect(reached.why.en).toContain('3 window updates');
    expect(reached.why.en).toContain('1000 B, 1000 B, 1000 B');
    expect(reached.why.en).toContain('min(4000 ÷ 2, 1000) = 1000');
    expect(reached.why.ja).toContain('1000 B, 1000 B, 1000 B');
  });

  it('several-updates near misses: with MSS 536 the slow reader’s window never shuts mid-transfer; a stopped reader reopens once', async () => {
    expect(byId(tcpFlowControlChallenges(await run('slow', 536)), 'several-updates').reached).toBe(
      false,
    );
    expect(
      byId(tcpFlowControlChallenges(await run('stops', 1460)), 'several-updates').reached,
    ).toBe(false);
  });

  it('three-rounds: a fast reader with MSS 1000 sends 8000 bytes in 3 rounds; with MSS 536 it takes 4', async () => {
    const reached = byId(tcpFlowControlChallenges(await run('fast', 1000)), 'three-rounds');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('8 data segments over 3 rounds');
    expect(reached.why.en).toContain('2 × 1000 = 2000 bytes');
    expect(reached.why.ja).toContain('2 × 1000 = 2000 バイト');
    expect(byId(tcpFlowControlChallenges(await run('fast', 536)), 'three-rounds').reached).toBe(
      false,
    );
  });
});
