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

/** The lesson at one tunnel MTU, with its send button. */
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

  it('refused: a DF ping one byte bigger than the tunnel MTU (577 bytes of data) is refused; the 1200-byte DF ping is not enough', async () => {
    const scene = lesson();
    // The closest wrong sends: too big by far, and DF clear at one byte too big.
    await scene.ping(true);
    expect(scene.byId('refused').reached).toBe(false);
    await scene.ping(false, 577);
    expect(scene.byId('refused').reached).toBe(false);
    await scene.ping(true, 577);
    const reached = scene.byId('refused');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      '605 bytes (577 of data + 8 of ICMP header + 20 of IP header)',
    );
    expect(reached.why.en).toContain('carrying MTU 604');
    expect(reached.why.en).toContain('remembered 604 as its path MTU');
    expect(reached.why.ja).toContain('この時点で');
  });

  it('fit-path-mtu: after the refusal, a DF ping of exactly the path MTU (576 bytes of data) arrives whole; 568 does not count', async () => {
    const scene = lesson();
    await scene.ping(true);
    // Fits, but is not the biggest that fits.
    await scene.ping(true, 568);
    expect(scene.byId('fit-path-mtu').reached).toBe(false);
    // One byte too big: refused.
    await scene.ping(true, 577);
    expect(scene.byId('fit-path-mtu').reached).toBe(false);
    await scene.ping(true, 576);
    const reached = scene.byId('fit-path-mtu');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('path MTU of 604');
    expect(reached.why.en).toContain('sent 604 bytes (576 of data + 28 of headers)');
    expect(reached.why.ja).toContain('Path MTU 604');
  });

  it('fit-path-mtu is not reached by a DF ping of the tunnel MTU before Host A learned the path MTU', async () => {
    const fresh = lesson();
    await fresh.ping(true, 576);
    expect(fresh.byId('fit-path-mtu').reached).toBe(false);

    const scene = lesson(1228);
    await scene.ping(true);
    expect(scene.byId('fit-path-mtu').reached).toBe(false);
    expect(scene.byId('ping-whole').reached).toBe(true);
  });
});

describe('TC-3032: a send is credited only from its own trace, not the previous one still on screen (X2)', () => {
  it('after a whole 604-byte packet, a 1200-byte ping on its way does not reach ping-whole', async () => {
    const scene = lesson();
    await scene.ping(true);
    await scene.ping(true, 576);
    // The new 1200-byte ping is the engine's last packet before its trace exists.
    const ping = scene.ping(false);
    expect(scene.byId('ping-whole').reached).toBe(false);
    await ping;
    expect(scene.byId('ping-whole').reached).toBe(false);
  });
});
