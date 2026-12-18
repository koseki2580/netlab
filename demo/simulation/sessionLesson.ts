/**
 * The Session Inspector lesson (REQ-652): the two messages of one HTTP
 * exchange, and where the exchange ended, read from the engine's traces.
 */
import type { HttpMessage, InFlightPacket } from '../../src/types/packets';
import { packetEnd, type PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import type { Bilingual } from '../components/LessonChallenges';
import type { GateOption } from './PredictGate';

function resolveNodeIp(topology: NetworkTopology, nodeId: string): string | null {
  const node = topology.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return null;
  if (typeof node.data.ip === 'string') return node.data.ip;
  return node.data.interfaces?.[0]?.ipAddress ?? null;
}

function buildHttpPacket(
  topology: NetworkTopology,
  opts: {
    id: string;
    sessionId: string;
    srcNodeId: string;
    dstNodeId: string;
    payload: HttpMessage;
  },
): InFlightPacket | null {
  const srcIp = resolveNodeIp(topology, opts.srcNodeId);
  const dstIp = resolveNodeIp(topology, opts.dstNodeId);
  if (!srcIp || !dstIp) return null;

  return {
    id: opts.id,
    sessionId: opts.sessionId,
    srcNodeId: opts.srcNodeId,
    dstNodeId: opts.dstNodeId,
    frame: {
      layer: 'L2',
      srcMac: '00:00:00:00:00:01',
      dstMac: '00:00:00:00:00:02',
      etherType: 0x0800,
      payload: {
        layer: 'L3',
        srcIp,
        dstIp,
        ttl: 64,
        protocol: 6,
        payload: {
          layer: 'L4',
          srcPort: 12345,
          dstPort: 80,
          seq: 0,
          ack: 0,
          flags: {
            syn: false,
            ack: true,
            fin: false,
            rst: false,
            psh: true,
            urg: false,
          },
          payload: opts.payload,
        },
      },
    },
    currentDeviceId: opts.srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/** The lesson's request: GET /api/data from the Client to the Server. */
export function sessionRequest(topology: NetworkTopology, sessionId: string) {
  return buildHttpPacket(topology, {
    id: `req-${sessionId}`,
    sessionId,
    srcNodeId: 'client',
    dstNodeId: 'server',
    payload: {
      layer: 'L7',
      httpVersion: 'HTTP/1.1',
      method: 'GET',
      url: '/api/data',
      headers: { host: 'netlab.local' },
    },
  });
}

/** The Server's answer, sent only once the request has arrived. */
export function sessionResponse(topology: NetworkTopology, sessionId: string) {
  return buildHttpPacket(topology, {
    id: `res-${sessionId}`,
    sessionId,
    srcNodeId: 'server',
    dstNodeId: 'client',
    payload: {
      httpVersion: 'HTTP/1.1',
      layer: 'L7',
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ok: true, source: 'server' }),
    },
  });
}

export type SessionEnd = 'both' | 'response-lost' | 'request-lost' | 'nothing';

export const SESSION_OPTIONS: readonly (GateOption & { readonly id: SessionEnd })[] = [
  {
    id: 'both',
    label: {
      en: 'The request arrives and the response comes back',
      ja: '要求が届き、応答も返ってくる',
    },
  },
  {
    id: 'response-lost',
    label: {
      en: 'The request arrives, but the response is lost',
      ja: '要求は届くが、応答が途中で失われる',
    },
  },
  {
    id: 'request-lost',
    label: {
      en: 'The request is lost on the way, so the Server sends no response',
      ja: '要求が途中で失われ、サーバは応答を送らない',
    },
  },
  {
    id: 'nothing',
    label: { en: 'Nothing leaves the Client', ja: 'Client から何も出ていかない' },
  },
];

/** Where the session ended, as the engine's traces say. */
export function sessionEnd(request: PacketTrace, response: PacketTrace | null): SessionEnd {
  if (request.status !== 'delivered') {
    return packetEnd(request)?.nodeId === 'client' ? 'nothing' : 'request-lost';
  }
  return response?.status === 'delivered' ? 'both' : 'response-lost';
}

const REASONS: Record<string, Bilingual> = {
  'node-down': { en: 'that device is down', ja: 'その機器が止まっている' },
  'interface-down': { en: 'that interface is down', ja: 'そのインターフェースが止まっている' },
  'link-down': { en: 'the link it needs is down', ja: '必要なリンクが切れている' },
  'ttl-exceeded': {
    en: 'its TTL ran out: with the link to the Server gone, the routers’ default routes pass it back and forth',
    ja: 'TTL が尽きた：サーバへのリンクがなくなり、2 台のルータがデフォルト経路で互いに送り返し続けたため',
  },
  'no-route': { en: 'it has no way on to the Server', ja: 'サーバへ進む道がない' },
};

/**
 * A device that is off answers no ARP (REQ-742): the asker keeps the packet.
 * Names the device it asked for, from the address its last question carried.
 */
function unanswered(
  trace: PacketTrace,
  askerId: string,
  topology: NetworkTopology | undefined,
): Bilingual {
  const asked = [...trace.hops]
    .reverse()
    .find((hop) => hop.event === 'arp-request' && hop.nodeId === askerId)?.arpFrame
    ?.payload.targetIp;
  const owner = topology?.nodes.find(
    (node) =>
      node.data.ip === asked ||
      (node.data.interfaces ?? []).some((iface) => iface.ipAddress === asked),
  );
  const name = owner?.data.label ?? asked ?? '';
  return {
    en: `it asked by ARP for ${asked ?? ''}, but ${name} is off and did not answer, so it could not send the frame`,
    ja: `ARP で ${asked ?? ''} を尋ねましたが、${name} は止まっていて答えませんでした。そのためフレームを送れません`,
  };
}

/** Why the session ended there; `topology` lets an unanswered ARP name the device asked. */
export function sessionWhy(
  request: PacketTrace,
  response: PacketTrace | null,
  topology?: NetworkTopology,
): Bilingual {
  const ended = (trace: PacketTrace): Bilingual => {
    const last = packetEnd(trace);
    const reason = (last?.reason === 'arp-no-reply'
      ? unanswered(trace, last.nodeId, topology)
      : undefined) ??
      REASONS[last?.reason ?? ''] ?? {
        en: last?.reason ?? '',
        ja: last?.reason ?? '',
      };
    return {
      en: `at ${last?.nodeLabel ?? ''} (${reason.en})`,
      ja: `${last?.nodeLabel ?? ''} で止まりました（${reason.ja}）`,
    };
  };
  switch (sessionEnd(request, response)) {
    case 'both':
      return {
        en: 'A session is one request and its response: two packets, each routed on its own, in opposite directions. Both arrived, so the session is a success.',
        ja: 'セッションは 1 つの要求とその応答です。パケットは 2 つで、向きは反対、それぞれ別々に経路が決まります。両方届いたので、このセッションは成功です。',
      };
    case 'response-lost':
      return {
        en: `The Server got the request and answered, but the response ended ${ended(response ?? request).en}. To the Client this looks the same as a lost request: it hears nothing.`,
        ja: `サーバは要求を受け取って応答しましたが、応答は ${ended(response ?? request).ja}。Client から見ると、要求が失われたときと同じで、何も返ってきません。`,
      };
    case 'nothing':
      return {
        en: `The request ended ${ended(request).en}, before it was on the network. No other device saw anything of this session.`,
        ja: `要求は、ネットワークに出る前に ${ended(request).ja}。ほかの機器は、このセッションのことを何も知りません。`,
      };
    case 'request-lost':
      return {
        en: `The request ended ${ended(request).en}. The Server never saw it, so there was no response to send, and the session has a request path but no response path. The Client hears nothing; a real one would send again and then give up after a timeout.`,
        ja: `要求は ${ended(request).ja}。サーバには届いていないので、返す応答もありません。このセッションには要求の経路だけがあり、応答の経路はありません。Client には何も返ってきません。実際の Client なら、送り直したあと、タイムアウトしてあきらめます。`,
      };
  }
}
