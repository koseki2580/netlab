/**
 * TC-2882: the ICMP lesson's challenges (REQ-449) are reached only by what the
 * simulation engine did with the learner's last send: which device answered
 * Host A, from which address, and with which ICMP message.
 */
import { describe, expect, it } from 'vitest';
import { icmpChallenges, icmpLessonActions, icmpObservation } from './icmpChallenges';
import { icmpTopology } from './icmpLesson';
import { simHarness } from './simHarness';

function lesson() {
  const harness = simHarness(icmpTopology());
  const challenges = () => icmpChallenges(icmpObservation(harness.state(), harness.topology));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { challenges, byId, ...icmpLessonActions(harness.engine, harness.topology) };
}

describe('TC-2882: the ICMP challenges are reached only by what the engine sent back to Host A', () => {
  it('none is reached before a send, nor by the echo reply from Host B', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['farther-router', false],
      ['carries-number', false],
    ]);
    await scene.send('echo');
    expect(scene.challenges().every((c) => !c.reached)).toBe(true);
  });

  it('farther-router: R2 answers the unrouted address after R1 passed it on; TTL 1 draws R1', async () => {
    const scene = lesson();
    await scene.send('ttl');
    expect(scene.byId('farther-router').reached).toBe(false);
    await scene.send('no-route');
    const reached = scene.byId('farther-router');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R2 answered from 10.0.1.2 with ICMP type 3, code 0');
    expect(reached.why.en).toContain('R1 had passed the packet on');
    expect(reached.why.ja).toContain('R2 が 10.0.1.2 から ICMP タイプ 3、コード 0');
  });

  it('carries-number: the DF packet draws “fragmentation needed” with MTU 1400; TTL 1 does not', async () => {
    const scene = lesson();
    await scene.send('ttl');
    expect(scene.byId('carries-number').reached).toBe(false);
    await scene.send('too-big');
    const reached = scene.byId('carries-number');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('R1 (10.0.0.1) answered type 3, code 4');
    expect(reached.why.en).toContain('MTU, 1400');
    expect(reached.why.ja).toContain('MTU 1400');
  });
});
