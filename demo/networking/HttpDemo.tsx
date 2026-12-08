import { useT } from '../localeContext';
import { useMemo, useState, type CSSProperties } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { LessonCanvas, LessonNote, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { SessionDetail } from '../../src/components/simulation/SessionDetail';
import { SessionList } from '../../src/components/simulation/SessionList';
import { SessionProvider, useSession } from '../../src/simulation/SessionContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { HttpMessage, InFlightPacket } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { stepTraceToEnd } from '../stepTraceToEnd';
import {
  requestHeaders as buildRequestHeaders,
  requestText,
  responseText,
  serverResponse,
  type HttpResponseSpec,
} from './httpExchange';

// ────────────────────────────────────────────────
// Topology: Client → Router → Server (port 80)
// ────────────────────────────────────────────────

const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 90, y: 200 },
      data: {
        label: 'Client',
        role: 'client',
        layerId: 'l7',
        ip: '192.168.1.10',
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 350, y: 200 },
      data: {
        label: 'Router',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '192.168.1.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:01',
          },
        ],
        staticRoutes: [
          { destination: '192.168.1.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: 'direct' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 610, y: 200 },
      data: {
        label: 'Server',
        role: 'server',
        layerId: 'l7',
        ip: '10.0.0.10',
      },
    },
  ],
  edges: [
    {
      id: 'e1',
      source: 'client-1',
      target: 'router-1',
      data: { sourcePort: '', targetPort: 'eth0' },
    },
    {
      id: 'e2',
      source: 'router-1',
      target: 'server-1',
      data: { sourcePort: 'eth1', targetPort: '' },
    },
  ],
  areas: [],
  routeTables: new Map(),
};

// ────────────────────────────────────────────────
// Styles
// ────────────────────────────────────────────────

const BUTTON_BASE: CSSProperties = {
  fontFamily: 'monospace',
  fontSize: 12,
  padding: '6px 14px',
  borderRadius: 6,
  border: 'none',
  cursor: 'pointer',
};

const BUTTON_PRIMARY: CSSProperties = { ...BUTTON_BASE, background: '#1d4ed8', color: '#fff' };
const BUTTON_SECONDARY: CSSProperties = {
  ...BUTTON_BASE,
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  border: '1px solid var(--netlab-border)',
};
const BUTTON_DISABLED: CSSProperties = {
  ...BUTTON_BASE,
  background: 'var(--netlab-bg-primary)',
  color: 'var(--netlab-text-secondary)',
  border: '1px solid var(--netlab-bg-surface)',
  cursor: 'not-allowed',
};

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────

function makeSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}`;
}

function resolveNodeIp(topology: NetworkTopology, nodeId: string): string | null {
  const node = topology.nodes.find((n) => n.id === nodeId);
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
          srcPort: 49152,
          dstPort: 80,
          seq: 0,
          ack: 0,
          flags: { syn: false, ack: true, fin: false, rst: false, psh: true, urg: false },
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

function findTrace(engine: SimulationEngine, packetId: string): PacketTrace | undefined {
  return engine.getState().traces.find((t) => t.packetId === packetId);
}

// ────────────────────────────────────────────────
// Inner component
// ────────────────────────────────────────────────

type Outcome = 'sending' | 'delivered' | 'dropped';

/** One request and its answer, as far as the learner has stepped. */
interface Exchange {
  sessionId: string;
  method: string;
  url: string;
  body?: string;
  request: string;
  requestOutcome: Outcome;
  response?: HttpResponseSpec;
  responseOutcome?: Outcome;
}

const MESSAGE_TEXT: CSSProperties = {
  margin: '4px 0',
  padding: '8px 10px',
  background: 'var(--netlab-bg-primary)',
  border: '1px solid var(--netlab-border)',
  borderRadius: 6,
  fontFamily: 'monospace',
  fontSize: 11,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  color: 'var(--netlab-text-primary)',
};

const HEADING: CSSProperties = { fontSize: 12, fontWeight: 700, margin: '8px 0 2px' };
const NOTE: CSSProperties = {
  fontSize: 11,
  lineHeight: 1.6,
  color: 'var(--netlab-text-secondary)',
  margin: '2px 0',
};

function HttpDemoInner() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, sendPacket } = useSimulation();
  const { sessions, startSession, attachTrace, selectSession, clearSessions } = useSession();
  const [isSending, setIsSending] = useState(false);
  const [exchange, setExchange] = useState<Exchange | null>(null);

  const sessionCount = useMemo(() => sessions.length, [sessions]);

  const sendHttp = async (method: string, url: string, body?: string) => {
    if (isSending) return;
    setIsSending(true);

    const sessionId = makeSessionId();
    const headers = buildRequestHeaders(body);
    setExchange({
      sessionId,
      method,
      url,
      ...(body !== undefined ? { body } : {}),
      request: requestText(method, url, headers, body),
      requestOutcome: 'sending',
    });

    startSession(sessionId, {
      srcNodeId: 'client-1',
      dstNodeId: 'server-1',
      protocol: 'HTTP',
      requestType: `${method} ${url}`,
    });
    selectSession(sessionId);

    try {
      const requestPayload: HttpMessage = {
        layer: 'L7',
        httpVersion: 'HTTP/1.1',
        method: method as NonNullable<HttpMessage['method']>,
        url,
        headers,
        ...(body !== undefined ? { body } : {}),
      };

      const requestPacket = buildHttpPacket(topology, {
        id: `req-${sessionId}`,
        sessionId,
        srcNodeId: 'client-1',
        dstNodeId: 'server-1',
        payload: requestPayload,
      });
      if (!requestPacket) return;

      await sendPacket(requestPacket);
      await stepTraceToEnd(engine);

      const requestTrace = findTrace(engine, requestPacket.id);
      if (requestTrace) {
        attachTrace(sessionId, requestTrace, 'request');
      }
      const requestOutcome: Outcome =
        requestTrace?.status === 'delivered' ? 'delivered' : 'dropped';
      setExchange((current) =>
        current?.sessionId === sessionId ? { ...current, requestOutcome } : current,
      );
    } finally {
      setIsSending(false);
    }
  };

  // The server's answer is sent, and shown, only when the learner asks for it.
  const answer = async () => {
    if (isSending || !exchange || exchange.requestOutcome !== 'delivered' || exchange.response) {
      return;
    }
    const { sessionId, method, url, body } = exchange;
    const response = serverResponse(method, url, body);
    setIsSending(true);
    setExchange((current) =>
      current?.sessionId === sessionId
        ? { ...current, response, responseOutcome: 'sending' }
        : current,
    );

    try {
      const responsePayload: HttpMessage = {
        layer: 'L7',
        httpVersion: 'HTTP/1.1',
        statusCode: response.statusCode,
        reasonPhrase: response.reasonPhrase,
        headers: response.headers,
        body: response.body,
      };

      const responsePacket = buildHttpPacket(topology, {
        id: `res-${sessionId}`,
        sessionId,
        srcNodeId: 'server-1',
        dstNodeId: 'client-1',
        payload: responsePayload,
      });
      if (!responsePacket) return;

      await sendPacket(responsePacket);
      await stepTraceToEnd(engine);

      const responseTrace = findTrace(engine, responsePacket.id);
      if (responseTrace) {
        attachTrace(sessionId, responseTrace, 'response');
      }
      const responseOutcome: Outcome =
        responseTrace?.status === 'delivered' ? 'delivered' : 'dropped';
      setExchange((current) =>
        current?.sessionId === sessionId ? { ...current, responseOutcome } : current,
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleClear = () => {
    clearSessions();
    engine.reset();
    setExchange(null);
  };

  const outcomeText = (outcome: Outcome, to: 'server' | 'client') => {
    if (outcome === 'sending') return t('Sending…', '送信中…');
    if (outcome === 'dropped') return t('Dropped on the way.', '途中で破棄されました。');
    return to === 'server'
      ? t(
          'Sent through the Router and delivered to the Server.',
          'ルータを通ってサーバに届きました。',
        )
      : t(
          'Sent through the Router and delivered to the Client.',
          'ルータを通ってクライアントに届きました。',
        );
  };

  return (
    <LessonSplit>
      <LessonCanvas canvas={<NetlabCanvas />}>
        <LessonNote
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            data-testid="http-get-root"
            onClick={() => void sendHttp('GET', '/')}
            disabled={isSending}
            style={isSending ? BUTTON_DISABLED : BUTTON_PRIMARY}
          >
            GET /
          </button>
          <button
            type="button"
            data-testid="http-get-user"
            onClick={() => void sendHttp('GET', '/users/42')}
            disabled={isSending}
            style={isSending ? BUTTON_DISABLED : BUTTON_PRIMARY}
          >
            GET /users/42
          </button>
          <button
            type="button"
            data-testid="http-post-echo"
            onClick={() => void sendHttp('POST', '/echo', 'A'.repeat(3000))}
            disabled={isSending}
            style={isSending ? BUTTON_DISABLED : BUTTON_PRIMARY}
          >
            POST /echo (3 KB)
          </button>
          <button type="button" onClick={handleClear} style={BUTTON_SECONDARY}>
            {t('Clear', '消去')}
          </button>

          <span
            style={{ color: 'var(--netlab-text-secondary)', fontFamily: 'monospace', fontSize: 11 }}
          >
            <span data-testid="http-session-count">{sessionCount}</span>
            {t(sessionCount === 1 ? ' session' : ' sessions', ' 件のセッション')}
          </span>
        </LessonNote>
      </LessonCanvas>

      <LessonPanel defaultWidth={340} minWidth={280} maxWidth={600}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
          <section
            tabIndex={0}
            aria-label={t('The HTTP exchange', 'HTTP のやり取り')}
            data-testid="http-exchange"
            style={{ flex: '0 1 auto', maxHeight: '60%', overflow: 'auto', padding: '0 4px' }}
          >
            <p data-testid="http-not-simulated" style={NOTE}>
              {t(
                'What is simulated: the request and the response each travel as one TCP segment to or from port 80. Opening the TCP connection (SYN, SYN-ACK, ACK) and closing it (FIN) are not simulated in this lesson; the TCP handshake lesson shows them.',
                'シミュレートしている範囲：リクエストとレスポンスは、それぞれ 1 つの TCP セグメントとしてポート 80 との間を運ばれます。TCP 接続を開く手順（SYN、SYN-ACK、ACK）と閉じる手順（FIN）は、このレッスンではシミュレートしていません。それらは TCP ハンドシェイクのレッスンで見られます。',
              )}
            </p>
            {exchange === null ? (
              <p style={NOTE}>
                {t(
                  'Press a request button. You will read the request the client writes, then let the server answer.',
                  'リクエストのボタンを押してください。クライアントが書くリクエストを読み、そのあとサーバに答えさせます。',
                )}
              </p>
            ) : (
              <>
                <div data-testid="http-request-heading" style={HEADING}>
                  {t('1. Client → Server: the request', '1. クライアント → サーバ：リクエスト')}
                </div>
                <pre data-testid="http-request-text" style={MESSAGE_TEXT}>
                  {exchange.request}
                </pre>
                <p data-testid="http-request-status" role="status" style={NOTE}>
                  {outcomeText(exchange.requestOutcome, 'server')}
                </p>
                {exchange.requestOutcome === 'delivered' && !exchange.response ? (
                  <button
                    type="button"
                    data-testid="http-answer"
                    onClick={() => void answer()}
                    disabled={isSending}
                    style={isSending ? BUTTON_DISABLED : BUTTON_PRIMARY}
                  >
                    {t('Let the server answer', 'サーバに答えさせる')}
                  </button>
                ) : null}
                {exchange.responseOutcome !== undefined ? (
                  <>
                    <div data-testid="http-response-heading" style={HEADING}>
                      {t(
                        '2. Server → Client: the response',
                        '2. サーバ → クライアント：レスポンス',
                      )}
                    </div>
                    {exchange.responseOutcome === 'delivered' && exchange.response ? (
                      <pre data-testid="http-response-text" style={MESSAGE_TEXT}>
                        {responseText(exchange.response)}
                      </pre>
                    ) : null}
                    <p data-testid="http-response-status" role="status" style={NOTE}>
                      {outcomeText(exchange.responseOutcome, 'client')}
                    </p>
                    {exchange.responseOutcome === 'delivered' ? (
                      <p data-testid="http-close-note" style={NOTE}>
                        {t(
                          'Both messages say Connection: close: the server closes the TCP connection after this response, so a next request would open a new one. That close (FIN) is not simulated here.',
                          'どちらのメッセージにも Connection: close があります。サーバはこのレスポンスのあと TCP 接続を閉じるので、次のリクエストは新しい接続を開きます。その切断（FIN）はここではシミュレートしていません。',
                        )}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </section>
          <div
            tabIndex={0}
            data-testid="http-sessions"
            style={{ flex: '0 0 auto', maxHeight: '25%', overflow: 'auto' }}
          >
            <SessionList />
          </div>
          <div tabIndex={0} style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <SessionDetail />
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

// ────────────────────────────────────────────────
// Wrapper
// ────────────────────────────────────────────────

export default function HttpDemo() {
  return (
    <DemoShell
      title="HTTP/1.1 Request-Response"
      desc="HTTP is a line-based protocol on top of TCP. Read the request line and headers the client sends, then let the server answer with a status line, headers and a body."
    >
      <NetlabProvider topology={TOPOLOGY}>
        <SimulationProvider>
          <SessionProvider>
            <HttpDemoInner />
          </SessionProvider>
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
