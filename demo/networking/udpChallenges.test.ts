/**
 * TC-2944: the UDP challenge (REQ-449) is reached only by the datagram the
 * simulation engine delivered on the learner's last send, driven by the
 * lesson's own send action on a headless engine.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from './simHarness';
import { udpChallenges, udpLessonActions, udpObservation } from './udpChallenges';
import { UDP_TOPOLOGY } from './UdpDemo';

function lesson() {
  const harness = simHarness(UDP_TOPOLOGY);
  const { send } = udpLessonActions(harness.engine, harness.sendPacket, harness.topology);
  const dns = () =>
    udpChallenges(udpObservation(harness.state(), harness.topology)).find(
      (c) => c.id === 'dns-port',
    )!;
  return { send, dns };
}

describe('TC-2944: the UDP challenge is reached only by a datagram the engine delivered to port 53', () => {
  it('is not reached before a send, nor by the lesson’s first send to port 7777', async () => {
    const scene = lesson();
    expect(scene.dns().reached).toBe(false);
    await scene.send(7777, 'hello');
    expect(scene.dns().reached).toBe(false);
  });

  it('is reached by a send to port 53, explained with the engine’s address, ports and steps', async () => {
    const scene = lesson();
    await scene.send(53, 'hello');
    const reached = scene.dns();
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('Server (10.0.0.20)');
    expect(reached.why.en).toContain('from port 49200 to port 53');
    expect(reached.why.ja).toContain('ポート 49200 からポート 53 宛て');
  });

  it('near miss: a later send to port 54 is not it, even after one to port 53', async () => {
    const scene = lesson();
    await scene.send(53, 'hello');
    await scene.send(54, 'hello');
    expect(scene.dns().reached).toBe(false);
  });
});
