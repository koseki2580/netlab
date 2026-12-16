/**
 * TC-2890 / TC-3064: the interface-aware lesson's challenges (REQ-449) are
 * reached only by what the simulation engine did with the learner's last send:
 * the interfaces R1's hop names, or R1 keeping the packet for itself. The
 * engine runs headless, driven as the page drives it.
 */
import { describe, expect, it } from 'vitest';
import { INTERFACE_AWARE_TOPOLOGY } from './InterfaceAwareDemo';
import {
  exitAnswer,
  exitWhy,
  interfaceAwareChallenges,
  interfaceAwareLessonActions,
  interfaceAwareObservation,
} from './interfaceAwareChallenges';
import { simHarness } from '../networking/simHarness';

function lesson() {
  const harness = simHarness(INTERFACE_AWARE_TOPOLOGY);
  const { sendTo } = interfaceAwareLessonActions(
    harness.engine,
    harness.topology,
    harness.sendPacket,
  );
  const challenges = () =>
    interfaceAwareChallenges(interfaceAwareObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  // The page sends A → B by itself when it opens.
  return { harness, challenges, byId, sendTo, sendAToB: () => sendTo('client-a', '10.0.0.10') };
}

describe('TC-2890: reverse-exit is reached only by a send that R1 sends out of eth0', () => {
  it('nothing is reached before a send, nor by the page’s own A → B (out of eth1)', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['reverse-exit', false],
      ['router-keeps', false],
    ]);
    await scene.sendAToB();
    expect(scene.challenges().some((c) => c.reached)).toBe(false);
  });

  it('near miss: Client B to R1’s eth0 address never leaves eth0 — R1 keeps it', async () => {
    const scene = lesson();
    await scene.sendTo('client-b', '192.168.1.1');
    expect(scene.byId('reverse-exit').reached).toBe(false);
  });

  it('B → A leaves R1 by eth0; the why names its interfaces and the route', async () => {
    const scene = lesson();
    await scene.sendAToB();
    await scene.sendTo('client-b', '192.168.1.10');
    const reached = scene.byId('reverse-exit');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Client B → Client A came in on eth1 and left on eth0');
    expect(reached.why.en).toContain('192.168.1.10 matched 192.168.1.0/24');
    expect(reached.why.ja).toContain('eth1 から入り、eth0 から出ました');
  });

  it('is not credited once a later send is on screen (A → B again)', async () => {
    const scene = lesson();
    await scene.sendTo('client-b', '192.168.1.10');
    await scene.sendAToB();
    expect(scene.byId('reverse-exit').reached).toBe(false);
  });
});

describe('TC-3064: router-keeps is reached when Client B’s packet to R1’s eth0 address stops at R1', () => {
  it('near misses: B → A (forwarded out of eth0); A → R1’s eth0 address (not from Client B)', async () => {
    const scene = lesson();
    await scene.sendTo('client-b', '192.168.1.10');
    expect(scene.byId('router-keeps').reached).toBe(false);
    await scene.sendTo('client-a', '192.168.1.1');
    expect(scene.byId('router-keeps').reached).toBe(false);
  });

  it('B → 192.168.1.1: delivered at R1 itself; the why names the address and interfaces', async () => {
    const scene = lesson();
    await scene.sendTo('client-b', '192.168.1.1');
    const reached = scene.byId('router-keeps');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('192.168.1.1 is in the network behind eth0');
    expect(reached.why.en).toContain('R1’s own address on eth0 (/24)');
    expect(reached.why.en).toContain('though it arrived on eth1');
    expect(reached.why.ja).toContain('R1 自身が eth0 に持つアドレス（/24）');
  });
});

describe('TC-3643: the exit-interface question is answered by R1’s hop on the trace', () => {
  it('A → B leaves eth1; B → A leaves eth0; B → R1’s eth0 address is kept', async () => {
    const scene = lesson();
    const read = () => {
      const observation = interfaceAwareObservation(scene.harness.state(), scene.harness.topology);
      return { answer: exitAnswer(observation), why: exitWhy(observation) };
    };
    await scene.sendAToB();
    expect(read().answer).toBe('eth1');
    await scene.sendTo('client-b', '192.168.1.10');
    expect(read().answer).toBe('eth0');
    expect(read().why?.en).toContain('192.168.1.10 matches 192.168.1.0/24');
    await scene.sendTo('client-b', '192.168.1.1');
    expect(read().answer).toBe('kept');
    expect(read().why?.ja).toContain('R1 自身が eth0 に持つアドレス');
  });
});
