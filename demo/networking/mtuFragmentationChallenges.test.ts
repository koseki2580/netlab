/**
 * TC-2880: the MTU lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did with the learner's last packet: its fragments, the
 * "fragmentation needed" answer and the path MTU Host A learned. Moving the
 * tunnel MTU builds a new network and engine, as the page does.
 */
import { describe, expect, it } from 'vitest';
import { buildFragmentedEchoTopology } from '../../src/scenarios/fragmented-echo';
import {
  mtuFragmentationChallenges,
  mtuLessonActions,
  mtuObservation,
} from './mtuFragmentationChallenges';
import { simHarness } from './simHarness';

/** The lesson at one tunnel MTU, with its two send buttons. */
function lesson(tunnelMtu = 604) {
  const harness = simHarness(buildFragmentedEchoTopology(tunnelMtu));
  const challenges = () =>
    mtuFragmentationChallenges(mtuObservation(harness.state(), harness.topology, harness.engine));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    challenges,
    byId,
    ...mtuLessonActions(harness.engine, harness.topology, harness.sendPacket),
  };
}

describe('TC-2880: the MTU challenges are reached only by what the engine did with the learner’s packet', () => {
  it('none is reached before a send, nor by the first ping at the default MTU', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['ping-whole', false],
      ['refused', false],
      ['fit-path-mtu', false],
    ]);
    await scene.ping(false);
    expect(scene.challenges().every((c) => !c.reached)).toBe(true);
  });

  it('ping-whole: at tunnel MTU 1228 the 1228-byte ping crosses whole; at 1224 it is split', async () => {
    const nearMiss = lesson(1224);
    await nearMiss.ping(false);
    expect(nearMiss.byId('ping-whole').reached).toBe(false);

    const scene = lesson(1228);
    await scene.ping(false);
    const reached = scene.byId('ping-whole');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1228 bytes on the wire: 1200 of data');
    expect(reached.why.en).toContain('The tunnel MTU is 1228');
    expect(reached.why.en).toContain('R1 sent it out tun0 whole');
    expect(reached.why.ja).toContain('1228 バイト');
  });

  it('refused: with DF set R1 drops the ping and reports the tunnel MTU; with DF clear it splits it', async () => {
    const scene = lesson();
    await scene.ping(false);
    expect(scene.byId('refused').reached).toBe(false);
    await scene.ping(true);
    const reached = scene.byId('refused');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('1228 bytes with DF set');
    expect(reached.why.en).toContain('carrying MTU 604');
    expect(reached.why.en).toContain('remembers 604 as its path MTU');
    expect(reached.why.ja).toContain('MTU 604');
  });

  it('fit-path-mtu: after the refusal, sending at the learned path MTU arrives whole', async () => {
    const scene = lesson();
    await scene.ping(true);
    // The closest wrong send: the same 1200-byte ping again, still too big.
    await scene.ping(true);
    expect(scene.byId('fit-path-mtu').reached).toBe(false);
    await scene.resendAtPathMtu();
    const reached = scene.byId('fit-path-mtu');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('path MTU of 604');
    expect(reached.why.en).toContain('sent 604 bytes (576 of data + 28 of headers)');
    expect(reached.why.ja).toContain('Path MTU 604');
  });

  it('fit-path-mtu is not reached by a DF ping that fits only because the tunnel MTU was raised', async () => {
    const scene = lesson(1228);
    await scene.ping(true);
    expect(scene.byId('fit-path-mtu').reached).toBe(false);
    expect(scene.byId('ping-whole').reached).toBe(true);
  });
});
