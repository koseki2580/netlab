import { useT } from '../localeContext';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { LessonCanvas, LessonPanel, LessonSplit, LessonStepBar } from '../components/LessonPanel';
import { LESSON_CARD } from '../components/lessonStyles';
import { FailureTogglePanel } from '../../src/components/simulation/FailureTogglePanel';
import { SessionDetail } from '../../src/components/simulation/SessionDetail';
import { SessionList } from '../../src/components/simulation/SessionList';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { FailureProvider, useFailure } from '../../src/simulation/FailureContext';
import { SessionProvider, useSession } from '../../src/simulation/SessionContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { SimulationEngine } from '../../src/simulation/SimulationEngine';
import type { FailureState } from '../../src/types/failure';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { stepTraceToEnd } from '../stepTraceToEnd';
import { PredictGate } from './PredictGate';
import {
  SESSION_OPTIONS,
  sessionEnd,
  sessionRequest,
  sessionResponse,
  sessionWhy,
} from './sessionLesson';

export const SESSION_DEMO_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client',
      type: 'client',
      position: { x: 90, y: 220 },
      data: {
        label: 'Client',
        role: 'client',
        layerId: 'l7',
        ip: '192.168.1.10',
      },
    },
    {
      id: 'r1',
      type: 'router',
      position: { x: 320, y: 220 },
      data: {
        label: 'R1',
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
            ipAddress: '10.0.1.1',
            prefixLength: 30,
            macAddress: '00:00:00:01:00:01',
          },
        ],
        staticRoutes: [
          { destination: '192.168.1.0/24', nextHop: 'direct' },
          { destination: '10.0.1.0/30', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '10.0.1.2' },
          { destination: '0.0.0.0/0', nextHop: '10.0.1.2' },
        ],
      },
    },
    {
      id: 'r2',
      type: 'router',
      position: { x: 550, y: 220 },
      data: {
        label: 'R2',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.1.2',
            prefixLength: 30,
            macAddress: '00:00:00:02:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:02:00:01',
          },
        ],
        staticRoutes: [
          { destination: '10.0.1.0/30', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '192.168.1.0/24', nextHop: '10.0.1.1' },
          { destination: '0.0.0.0/0', nextHop: '10.0.1.1' },
        ],
      },
    },
    {
      id: 'server',
      type: 'server',
      position: { x: 780, y: 220 },
      data: {
        label: 'Server',
        role: 'server',
        layerId: 'l7',
        ip: '10.0.0.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client', target: 'r1' },
    { id: 'e2', source: 'r1', target: 'r2' },
    { id: 'e3', source: 'r2', target: 'server' },
  ],
  areas: [],
  routeTables: new Map(),
};

const BUTTON_BASE: CSSProperties = {
  padding: '6px 14px',
  border: 'none',
  borderRadius: 5,
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 12,
};

const BUTTON_SECONDARY: CSSProperties = {
  ...BUTTON_BASE,
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  border: '1px solid var(--netlab-border)',
};

function makeSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}`;
}

function findTrace(engine: SimulationEngine, packetId: string): PacketTrace | undefined {
  return engine.getState().traces.find((trace) => trace.packetId === packetId);
}

/** Which failures are set, as one string: another set is another question. */
function failureKey(failure: FailureState): string {
  return [...failure.downNodeIds, ...failure.downEdgeIds, ...failure.downInterfaceIds]
    .sort()
    .join(',');
}

/** What is on its way; `done` once the last message has stopped on the diagram. */
type Stage = 'idle' | 'sending' | 'request' | 'response' | 'done';

function SessionDemoInner() {
  const t = useT();
  const { topology, hookEngine } = useNetlabContext();
  const { engine, sendPacket, state } = useSimulation();
  const { sessions, startSession, attachTrace, selectSession, clearSessions } = useSession();
  const { failureState, resetFailures } = useFailure();
  const [stage, setStage] = useState<Stage>('idle');
  const [round, setRound] = useState(0);
  const [request, setRequest] = useState<PacketTrace | null>(null);
  const [response, setResponse] = useState<PacketTrace | null>(null);
  const session = useRef<{ id: string; request: Request } | null>(null);
  const inFlight = useJourneyInFlight();

  const failures = failureKey(failureState);
  const failureCount =
    failureState.downNodeIds.size +
    failureState.downEdgeIds.size +
    failureState.downInterfaceIds.size;
  const running = stage !== 'idle' && stage !== 'done';

  // A verdict belongs to the failures it was sent under.
  useEffect(() => {
    setStage('idle');
  }, [failures]);

  const send = async () => {
    const id = makeSessionId();
    const httpRequest = new Request('https://netlab.local/api/data', { method: 'GET' });
    session.current = { id, request: httpRequest };
    setStage('sending');
    setResponse(null);
    engine.setHighlightMode('path');
    startSession(id, {
      srcNodeId: 'client',
      dstNodeId: 'server',
      protocol: 'HTTP',
      requestType: 'GET /api/data',
    });
    selectSession(id);
    await hookEngine.emit('fetch:intercept', {
      request: httpRequest,
      nodeId: 'client',
      sessionId: id,
    });
    const packet = sessionRequest(topology, id);
    if (!packet) return;
    await sendPacket(packet);
    const trace = findTrace(engine, packet.id);
    if (!trace) return;
    attachTrace(id, trace, 'request');
    setRequest(trace);
    setStage('request');
  };

  const respond = async () => {
    const current = session.current;
    const packet = current ? sessionResponse(topology, current.id) : null;
    if (!current || !packet) return;
    setStage('sending');
    await hookEngine.emit('fetch:respond', {
      request: current.request,
      response: new Response(JSON.stringify({ ok: true, source: 'server' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      nodeId: 'server',
      sessionId: current.id,
    });
    await sendPacket(packet);
    const trace = findTrace(engine, packet.id);
    if (trace) attachTrace(current.id, trace, 'response');
    setResponse(trace ?? null);
    setStage('response');
  };

  // The Server answers only once the request has been seen arriving.
  useEffect(() => {
    if (inFlight || (stage !== 'request' && stage !== 'response')) return;
    const next = stage === 'request' && request?.status === 'delivered' ? 'respond' : 'done';
    setStage('sending');
    void (async () => {
      // The session tracker hears of a hop only when it is stepped: step the
      // message that has just been watched to its end, so its session updates.
      await stepTraceToEnd(engine);
      if (next === 'respond') await respond();
      else setStage('done');
    })();
    // `respond` reads the refs and state of this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFlight, stage, state.currentTraceId]);

  const handleClear = () => {
    clearSessions();
    resetFailures();
    engine.clear();
    setStage('idle');
    setRound((now) => now + 1);
  };

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas minimap={false} pathHighlight="travelled" />} />
      <LessonStepBar step={false} />

      <LessonPanel
        defaultWidth={460}
        maxWidth={760}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 12 }}
        >
          <div data-testid="lesson-brief" style={{ ...LESSON_CARD, fontSize: 13, lineHeight: 1.7 }}>
            <strong style={{ fontSize: 15 }}>
              {t(
                'One exchange, two packets. Where does it end?',
                '1 回のやり取りで、パケットは 2 つ。どこで終わるでしょう？',
              )}
            </strong>
            <div>
              {t(
                'The Client asks the Server for /api/data over HTTP, and the Server answers once the request has reached it. This page keeps the two packets together as one session. Take a device or a link down if you like, then say where the session will end. (Over real TCP a handshake comes first; it is left out here.)',
                'Client が HTTP で Server に /api/data を要求し、Server は要求が届いたら応答します。この 2 つのパケットを、1 つの「セッション」としてまとめて見ます。必要なら機器やリンクを止め、セッションがどこで終わるかを予想してください。（実際の TCP では先にハンドシェイクがありますが、ここでは省いています。）',
              )}
            </div>
          </div>

          <fieldset
            disabled={running}
            style={{ border: 'none', margin: 0, padding: 0, minWidth: 0, minHeight: 180 }}
          >
            <FailureTogglePanel />
          </fieldset>

          <PredictGate
            key={`${failures}/${round}`}
            prefix="session"
            runTestId="session-send"
            question={
              failureCount === 0
                ? {
                    en: 'Nothing is down. Where does the session end?',
                    ja: '何も止まっていません。セッションはどこで終わりますか？',
                  }
                : {
                    en: `${failureCount} ${failureCount === 1 ? 'thing is' : 'things are'} down. Where does the session end?`,
                    ja: `${failureCount} 件の障害があります。セッションはどこで終わりますか？`,
                  }
            }
            options={SESSION_OPTIONS}
            answer={request ? sessionEnd(request, response) : undefined}
            phase={stage === 'done' ? 'done' : running ? 'running' : 'ready'}
            runLabel={{ en: 'Send Request', ja: '要求を送る' }}
            why={request ? sessionWhy(request, response, topology) : undefined}
            onRun={() => void send()}
            onAgain={() => setStage('idle')}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <button type="button" onClick={handleClear} disabled={running} style={BUTTON_SECONDARY}>
              {t('Clear', '消去')}
            </button>
            <span style={{ color: 'var(--netlab-text-secondary)' }}>
              <span data-testid="session-count">{sessions.length}</span>
              {t(sessions.length === 1 ? ' session' : ' sessions', ' 件のセッション')}
            </span>
          </div>

          {running ? (
            <div
              data-testid="session-travelling"
              role="status"
              style={{ ...LESSON_CARD, fontSize: 13 }}
            >
              {response
                ? t('The response is on its way to the Client…', '応答が Client へ向かっています…')
                : t('The request is on its way…', '要求が進んでいます…')}
            </div>
          ) : sessions.length > 0 ? (
            <>
              <div data-testid="session-list" style={{ height: 180 }}>
                <SessionList />
              </div>
              <div data-testid="session-detail">
                <SessionDetail />
              </div>
            </>
          ) : null}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function SessionDemo() {
  return (
    <DemoShell
      title="Session Inspector"
      desc="Correlate request and response traces into one session lifecycle"
    >
      <NetlabProvider topology={SESSION_DEMO_TOPOLOGY}>
        <FailureProvider>
          <SimulationProvider>
            <SessionProvider>
              <SessionDemoInner />
            </SessionProvider>
          </SimulationProvider>
        </FailureProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
