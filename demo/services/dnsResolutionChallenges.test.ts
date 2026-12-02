/**
 * TC-2950: the DNS resolution lesson's challenges (REQ-449) are reached only by
 * the DNS messages the simulation engine put on the wire on the learner's last
 * lookup. The engine runs headless here, driven by the lesson's own lookups.
 */
import { describe, expect, it } from 'vitest';
import { dnsLabTopology } from '../../src/services/dnsFixture';
import { simHarness } from '../networking/simHarness';
import {
  dnsResolutionChallenges,
  dnsResolutionLessonActions,
  dnsResolutionObservation,
} from './dnsResolutionChallenges';

function lesson() {
  const harness = simHarness(dnsLabTopology());
  const { engine } = harness;
  const { lookup } = dnsResolutionLessonActions(engine, (client, name) =>
    engine.simulateDns(client, name, harness.failure()),
  );
  const byId = (id: string) =>
    dnsResolutionChallenges(dnsResolutionObservation(engine)).find((c) => c.id === id)!;
  return {
    byId,
    // The page's four buttons.
    first: () => lookup('client', 'www.example.com'),
    cached: () => lookup('client-b', 'www.example.com'),
    missing: () => lookup('client', 'nope.example.com'),
    missingCached: () => lookup('client-b', 'nope.example.com'),
  };
}

describe('TC-2950: the DNS resolution challenges are reached only by what the resolver asked', () => {
  it('nothing is reached before a lookup', () => {
    const scene = lesson();
    expect(scene.byId('one-server').reached).toBe(false);
    expect(scene.byId('nx-from-cache').reached).toBe(false);
  });

  it('one-server: a new name after the walk asks only the example.com server', async () => {
    const scene = lesson();
    await scene.first();
    // Near miss: the first walk asks three servers.
    expect(scene.byId('one-server').reached).toBe(false);
    await scene.missing();
    const reached = scene.byId('one-server');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('The resolver asked only example.com for nope.example.com');
    expect(reached.why.en).toContain('Its one answer was NXDOMAIN, passed on to PC.');
    expect(reached.why.ja).toContain('nope.example.com を example.com にだけ聞きました');
  });

  it('one-server near miss: the same new name with nothing cached walks from the root', async () => {
    const scene = lesson();
    await scene.missing();
    expect(scene.byId('one-server').reached).toBe(false);
  });

  it('one-server near miss: an answer from the cache asks no server at all', async () => {
    const scene = lesson();
    await scene.first();
    await scene.cached();
    expect(scene.byId('one-server').reached).toBe(false);
  });

  it('nx-from-cache: the second lookup of the missing name is answered from the negative cache', async () => {
    const scene = lesson();
    await scene.missing();
    // Near miss: the first NXDOMAIN had to be asked for.
    expect(scene.byId('nx-from-cache').reached).toBe(false);
    await scene.missingCached();
    const reached = scene.byId('nx-from-cache');
    expect(reached.reached).toBe(true);
    // The time left is the engine's: at most the SOA's 60 s (RFC 2308 §5).
    const left = Number(
      /(\d+) s were left of the time the SOA of example\.com/.exec(reached.why.en)?.[1],
    );
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(60);
    expect(reached.why.en).toContain('PC-B got NXDOMAIN in 2 messages');
    expect(reached.why.ja).toContain(`残りは ${left} 秒`);
  });

  it('nx-from-cache near miss: a cached answer for a name that exists is not NXDOMAIN', async () => {
    const scene = lesson();
    await scene.first();
    await scene.cached();
    expect(scene.byId('nx-from-cache').reached).toBe(false);
  });
});
