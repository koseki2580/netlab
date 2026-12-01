/**
 * TC-2900: the DHCP & DNS lesson's challenge (REQ-449) is reached only by
 * what the simulation engine did on the learner's last press: the messages it
 * sent and the DNS cache the client kept. The engine runs headless here,
 * driven by the lesson's own two actions.
 */
import { describe, expect, it } from 'vitest';
import { simHarness } from '../networking/simHarness';
import { dhcpDnsChallenges, dhcpDnsLessonActions, dhcpDnsObservation } from './dhcpDnsChallenges';
import { DHCP_DNS_DEMO_TOPOLOGY } from './DhcpDnsDemo';

function lesson() {
  const harness = simHarness(DHCP_DNS_DEMO_TOPOLOGY);
  const { engine } = harness;
  const challenges = () =>
    dhcpDnsChallenges(dhcpDnsObservation(harness.state(), engine.getDnsCache('dhcp-client')));
  const byId = (id: string) => challenges().find((c) => c.id === id)!;
  const actions = dhcpDnsLessonActions(
    engine,
    {
      simulateDhcp: (id) => engine.simulateDhcp(id, harness.failure()),
      simulateDns: (id, name) => engine.simulateDns(id, name, harness.failure()),
      sendPacket: harness.sendPacket,
    },
    { current: 49152 },
  );
  return {
    challenges,
    byId,
    getAddress: actions.getAddress,
    resolveAndFetch: () => actions.resolveAndFetch(() => undefined),
  };
}

describe('TC-2900: the DHCP & DNS challenge is reached only by a fetch the engine sent without DNS', () => {
  it('is not reached before anything is sent, nor after ① alone', async () => {
    const scene = lesson();
    expect(scene.challenges().map((c) => [c.id, c.reached])).toEqual([['from-cache', false]]);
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
