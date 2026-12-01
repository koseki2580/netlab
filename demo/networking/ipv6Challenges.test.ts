/**
 * TC-2888: the IPv6 lesson's challenge (REQ-449) is reached only by what the
 * simulation engine did with the learner's echoes: the Neighbor Solicitations
 * on its traces. The engine runs headless, driven the way the lesson drives it.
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
  const byId = (id: string) =>
    ipv6Challenges(ipv6Observation(harness.state())).find((c) => c.id === id)!;
  return { harness, byId, ...ipv6LessonActions(harness.engine) };
}

describe('TC-2888: the IPv6 challenge is reached only by an echo the engine sent without asking by NDP', () => {
  it('ndpAsks reads the engine’s Neighbor Solicitations: the Client asks for its router, R1 for the Server', async () => {
    const scene = lesson();
    await scene.sendEcho();
    const trace = currentTrace(scene.harness.state())!;
    expect(ndpAsks(trace).map(solicitedTarget)).toEqual(['2001:db8:1::1', '2001:db8:2::20']);
    expect(ndpAsks(trace, { by: 'client-1' }).map(solicitedTarget)).toEqual(['2001:db8:1::1']);
    expect(ndpAsks(trace, { forIp: '2001:db8:2::20' })[0]?.nodeId).toBe('router-1');
  });

  it('no-ndp is not reached before an echo, nor by the first echo, which asks twice', async () => {
    const scene = lesson();
    expect(scene.byId('no-ndp').reached).toBe(false);
    await scene.sendEcho();
    expect(scene.byId('no-ndp').reached).toBe(false);
  });

  it('no-ndp: the second echo asks nothing; the why names each earlier question and answer', async () => {
    const scene = lesson();
    await scene.sendEcho();
    await scene.sendEcho();
    const reached = scene.byId('no-ndp');
    expect(reached.reached).toBe(true);
    // The solicited-node group and its MAC, and R1's answered MAC, from the engine's frames.
    expect(reached.why.en).toContain('2001:db8:1::1 at ff02::1:ff00:1 (MAC 33:33:ff:00:00:01)');
    expect(reached.why.en).toContain('R1 answered 02:00:00:00:01:00');
    expect(reached.why.en).toContain('Dual-stack Server answered 02:00:00:00:00:20');
    expect(reached.why.ja).toContain('ff02::1:ff00:20');
  });
});
