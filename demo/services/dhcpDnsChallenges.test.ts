/**
 * TC-2900: the DHCP & DNS lesson's challenge (REQ-449) is reached only by
 * what the simulation engine did on the learner's last press: the messages it
 * sent and the DNS cache the client kept. The engine runs headless here,
 * driven by the lesson's own two actions.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import {
  dhcpDnsChallenges,
  dhcpDnsLessonActions,
  dhcpDnsObservation,
  type FetchBy,
} from './dhcpDnsChallenges';
import { DHCP_DNS_DEMO_TOPOLOGY } from './DhcpDnsDemo';

function lesson() {
  const harness = simHarness(DHCP_DNS_DEMO_TOPOLOGY);
  /** Each challenge's state after every message a press sends, as the page re-renders. */
  const seenMidPress: { id: string; reached: boolean; why: string }[][] = [];
  const { engine } = harness;
  const challenges = () =>
    dhcpDnsChallenges(dhcpDnsObservation(harness.state(), engine.getDnsCache('dhcp-client')));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  const actions = dhcpDnsLessonActions(
    engine,
    {
      simulateDhcp: (id) => engine.simulateDhcp(id, harness.failure()),
      simulateDns: (id, name) => engine.simulateDns(id, name, harness.failure()),
      sendPacket: async (packet) => {
        await harness.sendPacket(packet);
        seenMidPress.push(
          challenges().map((c) => ({ id: c.id, reached: c.reached, why: c.why.en })),
        );
      },
    },
    { current: 49152 },
  );
  return {
    challenges,
    byId,
    getAddress: actions.getAddress,
    resolveAndFetch: (by: FetchBy = 'name') => actions.resolveAndFetch(() => undefined, by),
    seenMidPress,
  };
}

describe('TC-2900: the DHCP & DNS challenge is reached only by a fetch the engine sent without DNS', () => {
  it('is not reached before anything is sent, nor after ① alone', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([
      ['from-cache', false],
      ['no-lookup-at-all', false],
    ]);
    const lease = await scene.getAddress();
    expect(lease?.assignedIp).toBe('192.168.1.101');
    expect(scene.byId('from-cache').reached).toBe(false);
  });

  it('near miss: the first ② asks DNS before fetching', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch();
    expect(scene.byId('from-cache').reached).toBe(false);
  });

  it('a second ② fetches by name from the cache, with no DNS message', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch();
    await scene.resolveAndFetch();
    const reached = scene.byId('from-cache');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('web.example.com → 192.168.1.10 (TTL 300 s)');
    expect(reached.why.en).toContain(
      'its 5 messages were TCP SYN, TCP SYN-ACK, TCP ACK, HTTP GET, HTTP 200',
    );
    expect(reached.why.en).toContain('straight to 192.168.1.10');
    expect(reached.why.ja).toContain('TTL 300 秒');
  });

  it('near miss: ① between the two lookups empties the cache, so ② asks again', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch();
    await scene.getAddress();
    await scene.resolveAndFetch();
    expect(scene.byId('from-cache').reached).toBe(false);
  });
});

describe('TC-3078: no-lookup-at-all is reached only by a fetch by address on a client that never resolved the name', () => {
  it('right after ①, ② by address sends no DNS message and reaches it', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch('address');
    const reached = scene.byId('no-lookup-at-all');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('had no entry for web.example.com');
    expect(reached.why.en).toContain('straight to 192.168.1.10');
    expect(reached.why.en).toContain(
      'Its 5 messages were TCP SYN, TCP SYN-ACK, TCP ACK, HTTP GET, HTTP 200',
    );
    expect(reached.why.ja).toContain('名前を使うときだけです');
    expect(scene.byId('from-cache').reached).toBe(false);
  });

  it('near miss: right after ①, ② by name asks DNS first', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch('name');
    expect(scene.byId('no-lookup-at-all').reached).toBe(false);
  });

  it('near miss for both: ② by name, then ② by address — no DNS, but the cache already knew the name and the GET did not use it', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch('name');
    await scene.resolveAndFetch('address');
    expect(scene.byId('no-lookup-at-all').reached).toBe(false);
    expect(scene.byId('from-cache').reached).toBe(false);
  });
});

describe('TC-3079: a press of ② counts only once it has finished (X2: no credit from a half-sent press)', () => {
  it('while the second ② is between its HTTP GET and HTTP 200, from-cache is not reached; once the 200 is back it is, with all 5 messages', async () => {
    const scene = lesson();
    await scene.getAddress();
    await scene.resolveAndFetch();
    scene.seenMidPress.length = 0;
    await scene.resolveAndFetch();
    const fromCache = scene.seenMidPress.map((seen) => seen.find((c) => c.id === 'from-cache')!);
    // SYN, SYN-ACK, ACK, GET: not yet. The 200: reached.
    expect(fromCache.map((c) => c.reached)).toEqual([false, false, false, false, true]);
    expect(fromCache[4]!.why).toContain('its 5 messages were');
  });
});
