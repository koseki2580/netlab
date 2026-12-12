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
import type { InFlightPacket } from '../../src/types/packets';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { stepTraceToEnd } from '../stepTraceToEnd';
import {
  requestHeaders as buildRequestHeaders,
  requestText,
  requestWire,
  responseText,
  responseWire,
  serverResponse,
  TCP_MSS,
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

/** One TCP segment of a message, as the engine sent and delivered it. */
interface SegmentRow {
  /** Sequence number relative to the message's first byte. */
  seq: number;
  bytes: number;
  delivered: boolean;
}

const CLIENT_PORT = 49152;
const SERVER_PORT = 80;

function resolveNodeIp(topology: NetworkTopology, nodeId: string): string | null {
  const node = topology.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  if (typeof node.data.ip === 'string') return node.data.ip;
  return node.data.interfaces?.[0]?.ipAddress ?? null;
}

/**
 * One TCP segment of a message: `data` is the message's bytes from `offset`,
 * and the segment's seq is that offset (relative to the message's first byte).
 */
function buildSegmentPacket(
  topology: NetworkTopology,
  opts: {
    id: string;
    sessionId: string;
    srcNodeId: string;
    dstNodeId: string;
    srcPort: number;
    dstPort: number;
    offset: number;
    data: string;
    last: boolean;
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
          srcPort: opts.srcPort,
          dstPort: opts.dstPort,
          seq: opts.offset,
          ack: 0,
          flags: { syn: false, ack: true, fin: false, rst: false, psh: opts.last, urg: false },
          payload: { layer: 'raw', data: opts.data },
        },
      },
    },
    currentDeviceId: opts.srcNodeId,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

/**
 * Cut `wire` at one MSS (REQ-614) and send each piece as its own TCP segment
 * through the simulator, one after another, each played to its end. The
 * simulator's own data transfer cuts at the MSS too, but its segments carry no
 * session, so the session panel could not follow them; these do.
 */
async function sendSegments(
  engine: SimulationEngine,
  sendPacket: (packet: InFlightPacket) => Promise<void>,
  topology: NetworkTopology,
  opts: {
    id: string;
    sessionId: string;
    srcNodeId: string;
    dstNodeId: string;
    srcPort: number;
    dstPort: number;
    wire: string;
  },
): Promise<{ rows: SegmentRow[]; traces: PacketTrace[] }> {
  const rows: SegmentRow[] = [];
  const traces: PacketTrace[] = [];
  const bytes = new TextEncoder().encode(opts.wire);
  const decoder = new TextDecoder();
  for (let offset = 0, index = 0; offset < bytes.length; offset += TCP_MSS, index += 1) {
    const chunk = bytes.slice(offset, offset + TCP_MSS);
    const packet = buildSegmentPacket(topology, {
      ...opts,
      id: `${opts.id}-${index}`,
      offset,
      data: decoder.decode(chunk),
      last: offset + chunk.length >= bytes.length,
    });
    if (!packet) break;
    await sendPacket(packet);
    await stepTraceToEnd(engine);
    const trace = engine.getState().traces.find((t) => t.packetId === packet.id);
    if (!trace) break;
    traces.push(trace);
    rows.push({ seq: offset, bytes: chunk.length, delivered: trace.status === 'delivered' });
    if (trace.status !== 'delivered') break;
  }
  return { rows, traces };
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
  requestSegments?: SegmentRow[];
  response?: HttpResponseSpec;
  responseOutcome?: Outcome;
  responseSegments?: SegmentRow[];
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

/** The segments one message took, as the engine carried them (REQ-614). */
function SegmentList({ testId, rows }: { testId: string; rows: SegmentRow[] }) {
  const t = useT();
  const total = rows.reduce((sum, row) => sum + row.bytes, 0);
  return (
    <div data-testid={testId} data-count={rows.length} style={{ ...NOTE, margin: '4px 0' }}>
      <div>
        {t(
          `${total} bytes in ${rows.length} TCP segment${rows.length === 1 ? '' : 's'} (at most ${TCP_MSS} bytes each: the MSS):`,
          `${total} バイトを ${rows.length} 個の TCP セグメントで送りました（1 個あたり最大 ${TCP_MSS} バイト＝MSS）：`,
        )}
      </div>
      <ol style={{ margin: '2px 0 0', paddingLeft: 20, fontFamily: 'monospace' }}>
        {rows.map((row, index) => (
          <li key={row.seq} data-testid={`${testId}-${index + 1}`}>
            {t(`seq ${row.seq} · ${row.bytes} B`, `seq ${row.seq}・${row.bytes} バイト`)}
          </li>
        ))}
      </ol>
    </div>
  );
}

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
      const { rows, traces } = await sendSegments(engine, sendPacket, topology, {
        id: `req-${sessionId}`,
        sessionId,
        srcNodeId: 'client-1',
        dstNodeId: 'server-1',
        srcPort: CLIENT_PORT,
        dstPort: SERVER_PORT,
        wire: requestWire(method, url, headers, body),
      });
      const last = traces[traces.length - 1];
      if (last) attachTrace(sessionId, last, 'request');
      const requestOutcome: Outcome =
        rows.length > 0 && rows.every((row) => row.delivered) ? 'delivered' : 'dropped';
      setExchange((current) =>
        current?.sessionId === sessionId
          ? { ...current, requestOutcome, requestSegments: rows }
          : current,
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
      const { rows, traces } = await sendSegments(engine, sendPacket, topology, {
        id: `res-${sessionId}`,
        sessionId,
        srcNodeId: 'server-1',
        dstNodeId: 'client-1',
        srcPort: SERVER_PORT,
        dstPort: CLIENT_PORT,
        wire: responseWire(response),
      });
      const last = traces[traces.length - 1];
      if (last) attachTrace(sessionId, last, 'response');
      const responseOutcome: Outcome =
        rows.length > 0 && rows.every((row) => row.delivered) ? 'delivered' : 'dropped';
      setExchange((current) =>
        current?.sessionId === sessionId
          ? { ...current, responseOutcome, responseSegments: rows }
          : current,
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
                `What is simulated: the request and the response travel to or from port 80 as TCP segments of at most ${TCP_MSS} bytes (the MSS: a 1500-byte link less 20 bytes of IP header and 20 of TCP header); each segment's seq counts the bytes before it in the message. Opening the TCP connection (SYN, SYN-ACK, ACK) and closing it (FIN) are not simulated in this lesson; the TCP handshake lesson shows them.`,
                `シミュレートしている範囲：リクエストとレスポンスは、ポート 80 との間を最大 ${TCP_MSS} バイトの TCP セグメントに分けて運ばれます（MSS＝1500 バイトのリンクから IP ヘッダ 20 バイトと TCP ヘッダ 20 バイトを引いた大きさ）。各セグメントの seq は、メッセージの中でその前にあるバイト数です。TCP 接続を開く手順（SYN、SYN-ACK、ACK）と閉じる手順（FIN）は、このレッスンではシミュレートしていません。それらは TCP ハンドシェイクのレッスンで見られます。`,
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
                {exchange.requestSegments ? (
                  <SegmentList testId="http-request-segments" rows={exchange.requestSegments} />
                ) : null}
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
                    {exchange.responseSegments ? (
                      <SegmentList
                        testId="http-response-segments"
                        rows={exchange.responseSegments}
                      />
                    ) : null}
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
          <div
            tabIndex={0}
            data-testid="http-session-detail"
            style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
          >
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
