/**
 * Challenges for the DHCP & DNS lesson (REQ-449): goals reached with the
 * lesson's two buttons, each checked against what the simulation engine did
 * on the learner's last press — the messages it sent and the DNS cache the
 * client kept — not against a model of the controls.
 */
import type { Challenge } from '../components/LessonChallenges';
import {
  buildAckPacket,
  buildSynAckPacket,
  buildSynPacket,
  generateISN,
} from '../../src/layers/l4-transport/tcpPacketBuilder';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { HttpMessage, InFlightPacket } from '../../src/types/packets';
import type { DhcpLeaseState, DnsCache } from '../../src/types/services';
import type { SimulationState } from '../../src/types/simulation';
import { sendFresh, simChallenge } from '../networking/simChallengeKit';

const CLIENT = 'dhcp-client';
export const WEB_NAME = 'web.example.com';
const WEB_ADDRESS = '192.168.1.10';

interface HttpStep {
  readonly from: 'dhcp-client' | 'web-server';
  readonly clientIp: string;
  readonly clientPort: number;
  /** The numbers the handshake before it agreed on, so they read as its continuation. */
  readonly seq: number;
  readonly ack: number;
  readonly message: HttpMessage;
}

/** One HTTP message on the connection the handshake opened: the GET, or the answer to it. */
function buildHttpPacket(step: HttpStep): InFlightPacket {
  const outward = step.from === 'dhcp-client';
  return {
    id: `http-web-${outward ? 'fetch' : 'answer'}-${Date.now()}`,
    srcNodeId: step.from,
    dstNodeId: outward ? 'web-server' : 'dhcp-client',
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp: outward ? step.clientIp : WEB_ADDRESS,
        dstIp: outward ? WEB_ADDRESS : step.clientIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: outward ? step.clientPort : 80,
          dstPort: outward ? 80 : step.clientPort,
          seq: step.seq,
          ack: step.ack,
          flags: {
            syn: false,
            // Every segment after the handshake carries ACK.
            ack: true,
            fin: false,
            rst: false,
            psh: true,
            urg: false,
          },
          payload: step.message,
        },
      },
    },
    currentDeviceId: step.from,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/** The page's simulation calls (`useSimulation()`'s, which run under the failure state). */
export interface DhcpDnsSim {
  readonly simulateDhcp: (clientNodeId: string) => Promise<unknown>;
  readonly simulateDns: (clientNodeId: string, hostname: string) => Promise<string | null>;
  readonly sendPacket: (packet: InFlightPacket) => Promise<void>;
}

type DhcpDnsEngine = Pick<
  SimulationEngine,
  | 'clear'
  | 'reset'
  | 'clearTraces'
  | 'getState'
  | 'selectTrace'
  | 'getDhcpLeaseState'
  | 'getDnsCache'
  | 'getRuntimeNodeIp'
>;

/**
 * The lesson's two buttons, called by the page and by the tests alike.
 * ① starts over (so the lease and the DNS cache are gone) and runs DHCP;
 * ② keeps them, looks the name up, opens a TCP connection and fetches the page.
 * `nextPort` is the client's next source port: a fresh one per connection.
 */
export function dhcpDnsLessonActions(
  engine: DhcpDnsEngine,
  sim: DhcpDnsSim,
  nextPort: { current: number },
) {
  // Each run records its exchange as several traces and leaves the last one
  // selected. Start the step-through at the first message instead, so stepping
  // walks the whole exchange in order.
  const selectFirstTrace = () => {
    const first = engine.getState().traces[0];
    if (first) engine.selectTrace(first.packetId);
  };

  return {
    getAddress: async (): Promise<DhcpLeaseState | null> => {
      await sendFresh(engine, () => sim.simulateDhcp(CLIENT));
      const lease = engine.getDhcpLeaseState(CLIENT);
      selectFirstTrace();
      return lease;
    },

    // The story in the order a real client lives it: look the name up, open a
    // connection (TCP's three messages), and only then ask for the page.
    resolveAndFetch: async (
      onResolved: (resolved: { name: string; address: string } | null) => void,
    ) => {
      engine.clearTraces();
      const clientIp = engine.getRuntimeNodeIp(CLIENT);
      if (!clientIp) return;
      const address = await sim.simulateDns(CLIENT, WEB_NAME);
      const entry = engine.getDnsCache(CLIENT)?.[WEB_NAME];
      onResolved(entry ? { name: WEB_NAME, address: entry.address } : null);
      if (address) {
        const clientPort = nextPort.current;
        nextPort.current += 1;
        // The engine's own connect reads a device's configured address, and this
        // client's address came from DHCP, so the three messages are built and
        // sent here: the same packets, through the same network.
        const clientIsn = generateISN(CLIENT, clientPort);
        const serverIsn = generateISN('web-server', 80);
        const outward = {
          srcNodeId: CLIENT,
          dstNodeId: 'web-server',
          srcIp: clientIp,
          dstIp: address,
          srcPort: clientPort,
          dstPort: 80,
        };
        const back = {
          srcNodeId: 'web-server',
          dstNodeId: CLIENT,
          srcIp: address,
          dstIp: clientIp,
          srcPort: 80,
          dstPort: clientPort,
        };
        await sim.sendPacket(buildSynPacket({ ...outward, seq: clientIsn, ack: 0 }));
        await sim.sendPacket(buildSynAckPacket({ ...back, seq: serverIsn, ack: clientIsn + 1 }));
        await sim.sendPacket(
          buildAckPacket({ ...outward, seq: clientIsn + 1, ack: serverIsn + 1 }),
        );
        await sim.sendPacket(
          buildHttpPacket({
            from: 'dhcp-client',
            clientIp,
            clientPort,
            seq: clientIsn + 1,
            ack: serverIsn + 1,
            message: {
              layer: 'L7',
              httpVersion: 'HTTP/1.1',
              method: 'GET',
              url: `http://${WEB_NAME}/api`,
              headers: { host: WEB_NAME },
            },
          }),
        );
        await sim.sendPacket(
          buildHttpPacket({
            from: 'web-server',
            clientIp,
            clientPort,
            seq: serverIsn + 1,
            ack: clientIsn + 1,
            message: {
              layer: 'L7',
              httpVersion: 'HTTP/1.1',
              statusCode: 200,
              reasonPhrase: 'OK',
              headers: { 'content-type': 'text/html' },
              body: '<h1>web.example.com</h1>',
            },
          }),
        );
      }
      selectFirstTrace();
    },
  };
}

/** What the engine did on the last press, and the DNS cache the client kept. */
export interface DhcpDnsObservation {
  readonly state: SimulationState;
  readonly dnsCache: DnsCache | null;
}

/** The engine's state as the lesson reads it. */
export function dhcpDnsObservation(
  state: SimulationState,
  dnsCache: DnsCache | null,
): DhcpDnsObservation {
  return { state, dnsCache };
}

interface CachedFacts {
  readonly name: string;
  readonly address: string;
  readonly ttl: number;
  readonly messages: readonly string[];
  readonly getTo: string;
}

/** The last press fetched the page by name with no DNS message, the answer coming from the cache. */
function fetchedFromCache(o: DhcpDnsObservation): CachedFacts | null {
  const { traces } = o.state;
  const get = traces.find((trace) => trace.label === 'HTTP GET' && trace.status === 'delivered');
  const asked = traces.some((trace) => trace.label?.startsWith('DNS'));
  const entry = o.dnsCache?.[WEB_NAME];
  const getTo = get?.hops[0]?.dstIp;
  if (!get || asked || !entry || getTo !== entry.address) return null;
  return {
    name: WEB_NAME,
    address: entry.address,
    ttl: entry.ttl,
    messages: traces.map((trace) => trace.label ?? trace.packetId),
    getTo,
  };
}

export function dhcpDnsChallenges(observation: DhcpDnsObservation): Challenge[] {
  return [
    simChallenge({
      id: 'from-cache',
      goal: {
        en: 'Fetch the page by its name without a single DNS message leaving the client.',
        ja: 'DNS のメッセージを 1 通も出さずに、名前でページを取ってきてください。',
      },
      hint: {
        en: 'The client needs the address only once. Where does it keep the answer, and which button would throw it away?',
        ja: 'Client が住所を知る必要があるのは 1 回だけです。答えをどこに覚えていて、どのボタンならそれが消えるでしょうか？',
      },
      placeholder: {
        en: 'A client keeps each DNS answer in its cache for the record’s TTL; until then it uses the cached address without asking.',
        ja: 'Client は DNS の答えを、そのレコードの TTL のあいだキャッシュに覚えています。そのあいだは聞かずに、覚えている住所を使います。',
      },
      facts: fetchedFromCache(observation),
      why: (f) => ({
        en: `The client’s DNS cache already held ${f.name} → ${f.address} (TTL ${f.ttl} s), so this press sent no DNS QUERY: its ${f.messages.length} messages were ${f.messages.join(', ')}, and the HTTP GET went straight to ${f.getTo}. Pressing ① starts the client over, and the cache goes with it.`,
        ja: `Client の DNS キャッシュには ${f.name} → ${f.address}（TTL ${f.ttl} 秒）がもう入っていたので、今回は DNS QUERY を送っていません。${f.messages.length} 通のメッセージは ${f.messages.join('、')} で、HTTP GET はそのまま ${f.getTo} へ向かいました。① を押すと Client は最初からやり直すので、キャッシュも消えます。`,
      }),
    }),
  ];
}
