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
export const WEB_ADDRESS = '192.168.1.10';

/** What ② types into the address bar: the server's name, or its address. */
export type FetchBy = 'name' | 'address';

interface HttpStep {
  readonly from: 'dhcp-client' | 'web-server';
  readonly clientIp: string;
  readonly clientPort: number;
  /** The numbers the handshake before it agreed on, so they read as its continuation. */
  readonly seq: number;
  readonly ack: number;
  readonly message: HttpMessage;
  readonly by: FetchBy;
}

/** One HTTP message on the connection the handshake opened: the GET, or the answer to it. */
function buildHttpPacket(step: HttpStep): InFlightPacket {
  const outward = step.from === 'dhcp-client';
  return {
    // The id records how the page was asked for, so the trace says it too.
    id: `http-web-${outward ? 'fetch' : 'answer'}-by-${step.by}-${Date.now()}`,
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
 * ② keeps them, looks the name up (unless it is given the address), opens a TCP
 * connection and fetches the page.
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
      by: FetchBy = 'name',
    ) => {
      engine.clearTraces();
      const clientIp = engine.getRuntimeNodeIp(CLIENT);
      if (!clientIp) return;
      // An address needs no lookup: DNS is only for names.
      let address: string | null = WEB_ADDRESS;
      if (by === 'name') {
        address = await sim.simulateDns(CLIENT, WEB_NAME);
        const entry = engine.getDnsCache(CLIENT)?.[WEB_NAME];
        onResolved(entry ? { name: WEB_NAME, address: entry.address } : null);
      } else {
        onResolved({ name: WEB_ADDRESS, address: WEB_ADDRESS });
      }
      const host = by === 'name' ? WEB_NAME : WEB_ADDRESS;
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
            by,
            message: {
              layer: 'L7',
              httpVersion: 'HTTP/1.1',
              method: 'GET',
              url: `http://${host}/api`,
              headers: { host },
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
            by,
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

/** One whole press of ②: the page was asked for and its answer came back. */
interface Fetched {
  readonly by: FetchBy;
  readonly getTo: string;
  readonly messages: readonly string[];
  readonly asked: boolean;
}

/**
 * The last press of ②, once it has finished (the HTTP 200 is back): how the GET
 * named the server, where it went, and whether any DNS message was sent. A
 * render in the middle of the press (GET sent, 200 not yet) is not a press.
 */
function lastFetch(o: DhcpDnsObservation): Fetched | null {
  const { traces } = o.state;
  const get = traces.find((trace) => trace.label === 'HTTP GET' && trace.status === 'delivered');
  const answered = traces.some((t) => t.label === 'HTTP 200' && t.status === 'delivered');
  const by = /^http-web-fetch-by-(name|address)-/.exec(get?.packetId ?? '')?.[1] as
    | FetchBy
    | undefined;
  const getTo = get?.hops[0]?.dstIp;
  if (!get || !answered || !by || !getTo) return null;
  return {
    by,
    getTo,
    messages: traces.map((trace) => trace.label ?? trace.packetId),
    asked: traces.some((trace) => trace.label?.startsWith('DNS')),
  };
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
  const fetched = lastFetch(o);
  const entry = o.dnsCache?.[WEB_NAME];
  if (!fetched || fetched.by !== 'name' || fetched.asked || !entry) return null;
  if (fetched.getTo !== entry.address) return null;
  return {
    name: WEB_NAME,
    address: entry.address,
    ttl: entry.ttl,
    messages: fetched.messages,
    getTo: fetched.getTo,
  };
}

interface NeverLookedUpFacts {
  readonly getTo: string;
  readonly messages: readonly string[];
}

/** The last press fetched the page with no DNS message while the client had never resolved the name. */
function fetchedWithoutAName(o: DhcpDnsObservation): NeverLookedUpFacts | null {
  const fetched = lastFetch(o);
  if (!fetched || fetched.asked || o.dnsCache?.[WEB_NAME]) return null;
  return { getTo: fetched.getTo, messages: fetched.messages };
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
    simChallenge({
      id: 'no-lookup-at-all',
      goal: {
        en: 'On a client that has just got its address (DNS cache empty), fetch the page without a single DNS message.',
        ja: '住所をもらったばかりで DNS キャッシュが空の Client から、DNS のメッセージを 1 通も出さずにページを取ってきてください。',
      },
      hint: {
        en: 'What question does DNS answer? Is there a way to ask for the page that leaves that question with nothing to do?',
        ja: 'DNS が答えるのはどんな質問でしょうか？ その質問をしなくて済むページの頼み方はないでしょうか？',
      },
      placeholder: {
        en: 'DNS only turns a name into an address. A client given the address itself has nothing to look up.',
        ja: 'DNS は名前を住所に変えるだけです。住所そのものを渡された Client には、調べることがありません。',
      },
      facts: fetchedWithoutAName(observation),
      why: (f) => ({
        en: `The client’s DNS cache had no entry for ${WEB_NAME}, and still this press sent no DNS message: the page was asked for by its address, so the HTTP GET went straight to ${f.getTo}. Its ${f.messages.length} messages were ${f.messages.join(', ')}. DNS is needed only when people use a name.`,
        ja: `Client の DNS キャッシュには ${WEB_NAME} がありませんでしたが、今回は DNS のメッセージを 1 通も送っていません。ページを住所で頼んだので、HTTP GET はそのまま ${f.getTo} へ向かいました。${f.messages.length} 通のメッセージは ${f.messages.join('、')} です。DNS が要るのは、名前を使うときだけです。`,
      }),
    }),
  ];
}
