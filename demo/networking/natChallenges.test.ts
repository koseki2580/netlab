/**
 * TC-2870: the NAT lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did on the learner's sends: its trace and the router's
 * translation table. The engine runs headless here, driven the way the lesson
 * drives it.
 */
import { describe, expect, it } from 'vitest';
import { NAT_DEMO_TOPOLOGY } from '../simulation/natDemoTopology';
import { natChallenges, natLastOut, natLessonActions, natObservation } from './natChallenges';
import { simHarness } from './simHarness';

/** The lesson with its four buttons: the page's own actions. */
function lesson() {
  const harness = simHarness(NAT_DEMO_TOPOLOGY);
  const actions = natLessonActions(harness.sendPacket);
  const challenges = () => natChallenges(natObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return {
    byId,
    challenges,
    ...actions,
    /** "Send the reply from Internet Host": to whoever sent last. */
    reply: () => actions.sendReply(natLastOut(harness.state())),
  };
}

describe('TC-2870: the NAT challenges are reached only by what the engine did on the learner’s sends', () => {
  it('none is reached before anything is sent', () => {
    expect(
      lesson()
        .challenges()
        .map((c) => [c.id, c.reached]),
    ).toEqual([
      ['reply-shared', false],
      ['forward-in', false],
    ]);
  });

  it('reply-shared: A and B send, the reply reaches B by the port the router gave B', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.sendFromB();
    expect(scene.byId('reply-shared').reached).toBe(false);
    await scene.reply();
    const reached = scene.byId('reply-shared');
    expect(reached.reached).toBe(true);
    // The engine's table: A got outside port 1024, B 1025, both on 203.0.113.1.
    expect(reached.why.en).toContain('203.0.113.1:1025');
    expect(reached.why.en).toContain('192.168.1.20:54322');
    expect(reached.why.en).toContain('192.168.1.10:54321 ↔ 203.0.113.1:1024');
    expect(reached.why.ja).toContain('ポート 1025');
  });

  it('reply-shared is not reached when B sends alone, nor when the reply goes to A', async () => {
    const alone = lesson();
    await alone.sendFromB();
    await alone.reply();
    expect(alone.byId('reply-shared').reached).toBe(false);

    const toA = lesson();
    await toA.sendFromB();
    await toA.sendFromA();
    await toA.reply();
    expect(toA.byId('reply-shared').reached).toBe(false);
  });

  it('forward-in: a packet from outside to port 8080 reaches Client A by the forwarding rule', async () => {
    const scene = lesson();
    await scene.sendInbound();
    const reached = scene.byId('forward-in');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('203.0.113.1:8080');
    expect(reached.why.en).toContain('192.168.1.10:80');
    expect(reached.why.en).toContain('Client A');
    expect(reached.why.ja).toContain('192.168.1.10:80');
  });

  it('forward-in is not reached by the reply that comes in to Client A', async () => {
    const scene = lesson();
    await scene.sendFromA();
    await scene.reply();
    expect(scene.byId('forward-in').reached).toBe(false);
  });
});
