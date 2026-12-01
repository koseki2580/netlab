/**
 * TC-2890: the interface-aware lesson's challenge (REQ-449) is reached only by
 * what the simulation engine did with the learner's sends: the interfaces R1's
 * hops name on each trace. The engine runs headless, driven as the page drives it.
 */
import { describe, expect, it } from 'vitest';
import { INTERFACE_AWARE_TOPOLOGY } from './InterfaceAwareDemo';
import {
  interfaceAwareChallenges,
  interfaceAwareLessonActions,
  interfaceAwareObservation,
} from './interfaceAwareChallenges';
import { simHarness } from '../networking/simHarness';

function lesson() {
  const harness = simHarness(INTERFACE_AWARE_TOPOLOGY);
  const { sendBetween } = interfaceAwareLessonActions(
    harness.engine,
    harness.topology,
    harness.sendPacket,
  );
  const byId = (id: string) =>
    interfaceAwareChallenges(interfaceAwareObservation(harness.state(), harness.topology)).find(
      (c) => c.id === id,
    )!;
  return {
    byId,
    // The page sends A → B by itself when it opens.
    sendAToB: () => sendBetween('client-a', 'client-b'),
    sendBToA: () => sendBetween('client-b', 'client-a'),
  };
}

describe('TC-2890: the interface-aware challenge is reached only by a send that leaves R1 by an earlier send’s way in', () => {
  it('is not reached before a send, nor after the page’s own A → B', async () => {
    const scene = lesson();
    expect(scene.byId('reverse-exit').reached).toBe(false);
    await scene.sendAToB();
    expect(scene.byId('reverse-exit').reached).toBe(false);
  });

  it('near miss: A → B again leaves by eth1 again, not by eth0', async () => {
    const scene = lesson();
    await scene.sendAToB();
    await scene.sendAToB();
    expect(scene.byId('reverse-exit').reached).toBe(false);
  });

  it('B → A after A → B leaves R1 by eth0; the why names both directions’ interfaces and routes', async () => {
    const scene = lesson();
    await scene.sendAToB();
    await scene.sendBToA();
    const reached = scene.byId('reverse-exit');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'Client A → Client B came in on eth0 and left on eth1, matching 10.0.0.0/24',
    );
    expect(reached.why.en).toContain('came in on eth1 and left on eth0');
    expect(reached.why.en).toContain('192.168.1.10 matched 192.168.1.0/24');
    expect(reached.why.ja).toContain('192.168.1.0/24');
  });
});
