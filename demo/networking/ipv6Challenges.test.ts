/**
 * TC-2888 / TC-3062: the IPv6 lesson's challenges (REQ-449) are reached only by
 * what the simulation engine did with the learner's last echo: the Neighbor
 * Solicitations on its trace and which device sent them. The engine runs
 * headless, driven the way the lesson drives it.
 */
import { describe, expect, it } from 'vitest';
import { buildIpv6DualStackTopology } from './Ipv6Demo';
import {
  ipv6Challenges,
  ipv6LessonActions,
  ipv6Observation,
  ndpAsks,
  solicitedTarget,
} from './ipv6Challenges';
import { currentTrace } from './simChallengeKit';
import { simHarness } from './simHarness';

function lesson() {
  const harness = simHarness(buildIpv6DualStackTopology());
  const challenges = () => ipv6Challenges(ipv6Observation(harness.state()));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  return { harness, challenges, byId, ...ipv6LessonActions(harness.engine) };
}

describe('TC-2888: the IPv6 challenges are reached only by who the engine made ask by NDP on the last echo', () => {
  it('ndpAsks reads the engine’s Neighbor Solicitations: the Client asks for its router, R1 for the Server', async () => {
    const scene = lesson();
    await scene.sendEcho();
    const trace = currentTrace(scene.harness.state())!;
    expect(ndpAsks(trace).map(solicitedTarget)).toEqual(['2001:db8:1::1', '2001:db8:2::20']);
    expect(ndpAsks(trace, { by: 'client-1' }).map(solicitedTarget)).toEqual(['2001:db8:1::1']);
    expect(ndpAsks(trace, { forIp: '2001:db8:2::20' })[0]?.nodeId).toBe('router-1');
  });

  it('none is reached before an echo, by the first Server echo (both ask), nor by a second (nobody asks)', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['router-only-asks', false],
      ['client-only-asks', false],
    ]);
    await scene.sendEcho();
    expect(scene.challenges().some((c) => c.reached)).toBe(false);
    await scene.sendEcho();
    expect(scene.challenges().some((c) => c.reached)).toBe(false);
  });

  it('router-only-asks: an echo to R1 first, then the Server: only R1 asks; the why names its question and answer', async () => {
    const scene = lesson();
    await scene.sendEcho('2001:db8:1::1');
    expect(scene.byId('router-only-asks').reached).toBe(false);
    await scene.sendEcho('2001:db8:2::20');
    const reached = scene.byId('router-only-asks');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'R1 asked for 2001:db8:2::20 at ff02::1:ff00:20 (MAC 33:33:ff:00:00:20) and Dual-stack Server answered 02:00:00:00:00:20',
    );
    expect(reached.why.ja).toContain('尋ねたのは R1 だけでした');
  });
});

describe('TC-3062: client-only-asks needs an echo to R1 with the Client’s cache empty', () => {
  it('an echo to R1’s far address: the Client asks for 2001:db8:1::1, its router on its own link', async () => {
    const scene = lesson();
    await scene.sendEcho('2001:db8:2::1');
    const reached = scene.byId('client-only-asks');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain(
      'Dual-stack Client asked for 2001:db8:1::1 at ff02::1:ff00:1 (MAC 33:33:ff:00:00:01) and R1 answered 02:00:00:00:01:00',
    );
    expect(reached.why.en).toContain('The Client asked for 2001:db8:1::1, not for 2001:db8:2::1');
    expect(reached.why.ja).toContain(
      'Client が尋ねたのは 2001:db8:2::1 ではなく 2001:db8:1::1 です',
    );
  });

  it('near miss: a second echo to R1 asks nothing; after forgetting, it asks again', async () => {
    const scene = lesson();
    await scene.sendEcho('2001:db8:1::1');
    expect(scene.byId('client-only-asks').reached).toBe(true);
    await scene.sendEcho('2001:db8:1::1');
    expect(scene.byId('client-only-asks').reached).toBe(false);
    scene.forget();
    expect(scene.byId('client-only-asks').reached).toBe(false);
    await scene.sendEcho('2001:db8:1::1');
    const reached = scene.byId('client-only-asks');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The Client asked for the destination itself');
  });
});
