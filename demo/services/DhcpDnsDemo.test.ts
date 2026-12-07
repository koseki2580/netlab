import { describe, expect, it } from 'vitest';
import { BEFORE_FIRST_STEP, dhcpClientNow } from '../components/stateAtStep';
import { simHarness } from '../networking/simHarness';
import type { PacketTrace } from '../../src/types/simulation';
import { dhcpDnsLessonActions } from './dhcpDnsChallenges';
import {
  DHCP_DNS_DEMO_TOPOLOGY,
  broadcastIgnored,
  dnsAnswerOnScreen,
  fetchStory,
  leaseOnScreen,
  leasedAddressCss,
} from './DhcpDnsDemo';

describe('what the DHCP/DNS lesson says its second button ran', () => {
  /** TC-625 — look the name up, open a connection, then fetch: the handshake is counted from what was sent. */
  it('reads a first press as lookup, three handshake messages, a request and its answer', () => {
    const story = fetchStory([
      'DNS QUERY',
      'DNS RESPONSE',
      'TCP SYN',
      'TCP SYN-ACK',
      'TCP ACK',
      'HTTP GET',
      'HTTP 200',
    ]);
    expect(story).toEqual({
      lookedUp: true,
      handshake: ['TCP SYN', 'TCP SYN-ACK', 'TCP ACK'],
      asked: true,
      answered: true,
    });
  });

  /** TC-625 — a second press finds the name remembered, and the summary does not claim a lookup. */
  it('reads a press with the name remembered as no lookup', () => {
    const story = fetchStory(['TCP SYN', 'TCP SYN-ACK', 'TCP ACK', 'HTTP GET', 'HTTP 200']);
    expect(story.lookedUp).toBe(false);
    expect(story.handshake).toHaveLength(3);
    expect(story.answered).toBe(true);
  });

  it('claims nothing that was not sent', () => {
    expect(fetchStory(['DNS QUERY', undefined])).toEqual({
      lookedUp: false,
      handshake: [],
      asked: false,
      answered: false,
    });
  });
});

describe('the address DHCP lent, on the diagram', () => {
  /** TC-626 — drawn under the client, where every other host shows its address. */
  it('is drawn under the DHCP client and nowhere else', () => {
    const css = leasedAddressCss('192.168.1.101');
    expect(css).toContain('[data-id="dhcp-client"] [data-testid="topology-node"]::after');
    expect(css).toContain('content:"192.168.1.101"');
    expect(css.match(/\{/g)).toHaveLength(1);
  });

  it('keeps anything that is not part of an address out of the style', () => {
    const css = leasedAddressCss('1.2.3.4";}body{display:none');
    expect(css).toContain('content:"1.2.3.4";');
    expect(css.match(/\{/g)).toHaveLength(1);
  });
});

// TC-702: the client's state follows the message on screen, not the end of the exchange.
describe('the DHCP client at the message on screen (TC-702)', () => {
  const lease = '192.168.1.101';

  it('has no address while DISCOVER, OFFER or REQUEST is on screen', () => {
    for (const label of ['DHCP DISCOVER', 'DHCP OFFER', 'DHCP REQUEST']) {
      const now = dhcpClientNow(label, true, lease);
      expect(now.state).not.toBe('BOUND');
      expect(now.address).toBeNull();
    }
  });

  it('is still waiting while the ACK is on its way', () => {
    expect(dhcpClientNow('DHCP ACK', false, lease)).toMatchObject({
      state: 'REQUESTING',
      address: null,
    });
  });

  it('is BOUND with the leased address once the ACK has arrived', () => {
    expect(dhcpClientNow('DHCP ACK', true, lease)).toMatchObject({
      state: 'BOUND',
      address: lease,
    });
  });
});

/** The lesson's two presses on a headless engine, as the page runs them. */
async function pressed(fetchBy: 'name' | 'address' = 'name', presses = 1) {
  const harness = simHarness(DHCP_DNS_DEMO_TOPOLOGY);
  const { engine } = harness;
  const actions = dhcpDnsLessonActions(
    engine,
    {
      simulateDhcp: (id) => engine.simulateDhcp(id, harness.failure()),
      simulateDns: (id, name) => engine.simulateDns(id, name, harness.failure()),
      sendPacket: (packet) => harness.sendPacket(packet),
    },
    { current: 49152 },
  );
  await actions.getAddress();
  const dhcp = [...harness.state().traces];
  for (let press = 0; press < presses; press += 1) {
    await actions.resolveAndFetch(() => undefined, fetchBy);
  }
  return { dhcp, fetch: [...harness.state().traces] };
}

const byLabel = (traces: readonly PacketTrace[], label: string) =>
  traces.find((trace) => trace.label === label)!;
const lastStep = (trace: PacketTrace) => trace.hops.length - 1;

// TC-3180: a broadcast reaches every device on the LAN; those it is not for ignore it.
describe('the DHCP broadcast heard by every device on the LAN (TC-3180)', () => {
  it('marks nobody before the copies leave SW-1, and DNS Server and Web Server once they arrive', async () => {
    const { dhcp } = await pressed();
    const discover = byLabel(dhcp, 'DHCP DISCOVER');
    const atSwitch = discover.hops.findIndex((hop) => hop.nodeId === 'switch-1');
    for (let step = 0; step <= atSwitch; step += 1) {
      expect(broadcastIgnored({ trace: discover, step })).toEqual([]);
    }
    const heard = [
      { nodeId: 'dns-server', why: 'not-a-server' },
      { nodeId: 'web-server', why: 'not-a-server' },
    ];
    expect(broadcastIgnored({ trace: discover, step: lastStep(discover) })).toEqual(heard);
    // The whole journey drawn at once (no step yet) has the copies arrived too.
    expect(broadcastIgnored({ trace: discover, step: BEFORE_FIRST_STEP })).toEqual(heard);
  });

  it('says a message from the server is ignored as not for them', async () => {
    const { dhcp } = await pressed();
    const offer = byLabel(dhcp, 'DHCP OFFER');
    expect(broadcastIgnored({ trace: offer, step: lastStep(offer) })).toEqual([
      { nodeId: 'dns-server', why: 'not-the-asker' },
      { nodeId: 'web-server', why: 'not-the-asker' },
    ]);
  });

  it('marks nothing for a message no switch flooded', async () => {
    const { fetch } = await pressed();
    const query = byLabel(fetch, 'DNS QUERY');
    expect(broadcastIgnored({ trace: query, step: lastStep(query) })).toEqual([]);
    expect(broadcastIgnored({ trace: null, step: BEFORE_FIRST_STEP })).toEqual([]);
  });
});

// TC-3181: no result before the message that produces it is on screen.
describe('results only once their message is on screen (TC-3181)', () => {
  it('shows the lease only at the delivered ACK, or once ② is on screen', async () => {
    const { dhcp, fetch } = await pressed();
    for (const trace of dhcp) {
      for (let step = BEFORE_FIRST_STEP; step <= lastStep(trace); step += 1) {
        const bound = trace.label === 'DHCP ACK' && step === lastStep(trace);
        expect(leaseOnScreen({ trace, step }, true), `${trace.label} at ${step}`).toBe(bound);
      }
    }
    expect(leaseOnScreen({ trace: byLabel(fetch, 'DNS QUERY'), step: 0 }, true)).toBe(true);
    expect(leaseOnScreen({ trace: byLabel(dhcp, 'DHCP ACK'), step: 2 }, false)).toBe(false);
  });

  it('shows the DNS answer only once DNS RESPONSE is delivered, or a later message is on screen', async () => {
    const { fetch } = await pressed();
    const query = byLabel(fetch, 'DNS QUERY');
    const response = byLabel(fetch, 'DNS RESPONSE');
    const lookedUp = fetchStory(fetch.map((trace) => trace.label)).lookedUp;
    expect(lookedUp).toBe(true);
    for (let step = BEFORE_FIRST_STEP; step <= lastStep(query); step += 1) {
      expect(dnsAnswerOnScreen(fetch, { trace: query, step }, lookedUp)).toBe(false);
    }
    for (let step = BEFORE_FIRST_STEP; step < lastStep(response); step += 1) {
      expect(dnsAnswerOnScreen(fetch, { trace: response, step }, lookedUp)).toBe(false);
    }
    expect(dnsAnswerOnScreen(fetch, { trace: response, step: lastStep(response) }, lookedUp)).toBe(
      true,
    );
    expect(dnsAnswerOnScreen(fetch, { trace: byLabel(fetch, 'TCP SYN'), step: 0 }, lookedUp)).toBe(
      true,
    );
  });

  it('states at once a press that sent no DNS message', async () => {
    for (const { fetchBy, presses } of [
      { fetchBy: 'address' as const, presses: 1 },
      { fetchBy: 'name' as const, presses: 2 },
    ]) {
      const { fetch } = await pressed(fetchBy, presses);
      const lookedUp = fetchStory(fetch.map((trace) => trace.label)).lookedUp;
      expect(lookedUp).toBe(false);
      expect(
        dnsAnswerOnScreen(fetch, { trace: fetch[0]!, step: BEFORE_FIRST_STEP }, lookedUp),
      ).toBe(true);
    }
  });
});
