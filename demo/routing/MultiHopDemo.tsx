import { useEffect, useState } from 'react';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { RouteTable, RouteTablePanel } from '../../src/components/controls/RouteTable';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { usePacketInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import {
  LessonCanvas,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  LessonStepBar,
} from '../components/LessonPanel';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
} from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  MULTI_HOP_SERVER_IP,
  multiHopChallenges,
  multiHopLessonActions,
  multiHopObservation,
  type MultiHopSent,
} from '../networking/multiHopChallenges';
import { useNetlabContext } from '../../src/components/NetlabContext';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { tracerouteRows, type TracerouteRow } from './traceroute';
import { routesUsedToward, type RouteUsed } from './multiHopRoutesUsed';
import { diagramNoteRules } from '../course/courseDiagram';
import type { DiagramNote } from '../course/courseSteps';
import { isInSubnet } from '../../src/utils/cidr';
import { useViewport } from '../../src/utils/useViewport';

// ──────────────────────────────────────────────────────────────
// Client → R1 → R2 → Server
//
// Subnets:
//   10.0.0.0/24   — client side  (client-1 : 10.0.0.10, R1 eth0 : 10.0.0.1)
//   172.16.0.0/30 — inter-router (R1 eth1 : 172.16.0.1, R2 eth0 : 172.16.0.2)
//   203.0.113.0/24 — server side (R2 eth1 : 203.0.113.1, server-1 : 203.0.113.10)
// ──────────────────────────────────────────────────────────────

const TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 60, y: 200 },
      data: {
        label: 'Client',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.0.10',
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 300, y: 200 },
      data: {
        label: 'R-1',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '00:00:00:01:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '172.16.0.1',
            prefixLength: 30,
            macAddress: '00:00:00:01:00:01',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: '172.16.0.2' },
          { destination: '0.0.0.0/0', nextHop: '172.16.0.2' },
        ],
      },
    },
    {
      id: 'router-2',
      type: 'router',
      position: { x: 560, y: 200 },
      data: {
        label: 'R-2',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '172.16.0.2',
            prefixLength: 30,
            macAddress: '00:00:00:02:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:02:00:01',
          },
        ],
        staticRoutes: [
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.16.0.1' },
          // No default route: it led to 203.0.113.254, which no device on the
          // diagram has (REQ-487). R-2 is attached to every other network.
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 800, y: 200 },
      data: {
        label: 'Server',
        role: 'server',
        layerId: 'l7',
        ip: '203.0.113.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1', type: 'smoothstep' },
    { id: 'e2', source: 'router-1', target: 'router-2', type: 'smoothstep' },
    { id: 'e3', source: 'router-2', target: 'server-1', type: 'smoothstep' },
  ],
  areas: [],
  routeTables: new Map(),
};

export const MULTI_HOP_DEMO_TOPOLOGY = TOPOLOGY;

const CANVAS_SCOPE = '[data-testid="netlab-canvas"]';

/**
 * Each router's address on each side, under the half of its box that faces
 * that side's network (REQ-487): the route tables name 172.16.0.2 and
 * 172.16.0.1, and a learner has to find them on the picture.
 */
function routerSideNotes(topology: NetworkTopology): DiagramNote[] {
  const notes: DiagramNote[] = [];
  for (const router of topology.nodes) {
    if (router.data.role !== 'router') continue;
    for (const side of router.data.interfaces ?? []) {
      const cidr = `${side.ipAddress}/${side.prefixLength}`;
      const peer = topology.nodes.find(
        (node) =>
          node.id !== router.id &&
          [node.data.ip, ...(node.data.interfaces ?? []).map((other) => other.ipAddress)].some(
            (ip) => typeof ip === 'string' && isInSubnet(ip, cidr),
          ),
      );
      const left = peer !== undefined && peer.position.x < router.position.x;
      notes.push({
        nodeId: router.id,
        place: left ? 'below-left' : 'below-right',
        text: left ? `← ${side.ipAddress}` : `${side.ipAddress} →`,
      });
    }
  }
  return notes;
}

/** The same addresses as lines, one router each, for a screen too narrow to draw them. */
function routerSideLines(topology: NetworkTopology): string[] {
  const lines = new Map<string, string[]>();
  for (const note of routerSideNotes(topology)) {
    const label = topology.nodes.find((node) => node.id === note.nodeId)?.data.label ?? note.nodeId;
    lines.set(label, [...(lines.get(label) ?? []), note.text]);
  }
  return [...lines].map(([label, sides]) => `${label}: ${sides.join(', ')}`);
}

export default function MultiHopDemo() {
  const { isNarrow } = useViewport();
  return (
    <DemoShell
      title="Multi-Hop Routing"
      desc="Traffic crosses two routers through three distinct subnets"
    >
      <NetlabProvider topology={TOPOLOGY}>
        <SimulationProvider>
          {/* Pinned on a phone: the ping and the traceroute sit under a diagram
              that stays on screen while their packets move (REQ-602). */}
          <LessonSplit pinned>
            <LessonCanvas
              canvas={
                <>
                  {/* On a phone the devices stand too close for the notes: they are listed in the panel. */}
                  {!isNarrow && (
                    <style>
                      {diagramNoteRules(routerSideNotes(TOPOLOGY), CANVAS_SCOPE).join('\n')}
                    </style>
                  )}
                  <NetlabCanvas showPacketFacts />
                </>
              }
            >
              {/* Over the diagram on a wide screen; on a phone it is read in the
                  panel, after the ping whose route rows it marks. */}
              {!isNarrow && <RouteTable />}
            </LessonCanvas>
            <LessonStepBar step={false} />
            <LessonPanel defaultWidth={380} maxWidth={640} style={PANEL_STYLE}>
              {isNarrow && (
                <div
                  data-testid="multi-hop-address-legend"
                  style={{
                    ...LESSON_CARD,
                    fontFamily: 'monospace',
                    fontSize: 12,
                    marginBottom: 12,
                  }}
                >
                  {routerSideLines(TOPOLOGY).map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              )}
              <MultiHopTools />
            </LessonPanel>
          </LessonSplit>
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  padding: 12,
};

const SERVER_IP = MULTI_HOP_SERVER_IP;
const MAX_TTL = 8;

/** How a traceroute row's answer reads. */
function useAnswerText() {
  const t = useT();
  return (row: TracerouteRow) =>
    row.answer === 'time-exceeded'
      ? t('time exceeded', '時間超過 (time exceeded)')
      : row.answer === 'echo-reply'
        ? t('echo reply: the destination', 'エコー応答: 宛先')
        : t('no answer', '応答なし');
}

/** The ping and the traceroute, and the challenges they reach. */
function MultiHopTools() {
  const { engine, state } = useSimulation();
  const { topology } = useNetlabContext();
  const [lastSent, setLastSent] = useState<MultiHopSent | null>(null);
  // The same actions the challenge tests call; each reports the trace it produced.
  const actions = multiHopLessonActions(engine, setLastSent);
  // What a send shows waits until its packet has been seen arriving (REQ-591).
  const inFlight = usePacketInFlight(lastSent?.traceId ?? null);
  const { isNarrow } = useViewport();
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <TraceroutePanel run={actions.traceroute} inFlight={inFlight} />
      <TtlPingPanel ping={actions.ping} inFlight={inFlight} />
      {isNarrow && (
        <div data-testid="multi-hop-route-table" style={{ overflowX: 'auto' }}>
          <RouteTablePanel />
        </div>
      )}
      {/* Goals from the start; each is reached only by the trace the last send produced. */}
      <LessonChallenges
        lessonId="multi-hop"
        pending={inFlight}
        challenges={multiHopChallenges(multiHopObservation(state, topology, lastSent))}
      />
      {/* Each hop's TTL, and the chosen hop in full (REQ-592, REQ-593). */}
      {state.traces.length > 0 && (
        <div
          data-testid="lesson-trace-timeline"
          style={{
            height: 320,
            border: '1px solid var(--netlab-bg-surface)',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <PacketTimeline holdUnreached showTtl />
        </div>
      )}
      {state.traces.length > 0 && (
        <div data-testid="lesson-hop-details" style={{ overflowX: 'auto' }}>
          <HopInspector holdUnreached />
        </div>
      )}
    </div>
  );
}

/** One ping from the client with the TTL the learner picks, and the answer it draws. */
function TtlPingPanel({
  ping,
  inFlight,
}: {
  ping: (ttl: number) => Promise<PacketTrace>;
  inFlight: boolean;
}) {
  const t = useT();
  const answerText = useAnswerText();
  const { engine, isRecomputing } = useSimulation();
  const [ttl, setTtl] = useState(1);
  const [answer, setAnswer] = useState<{
    ttl: number;
    row: TracerouteRow;
    used: RouteUsed[];
  } | null>(null);
  const [running, setRunning] = useState(false);
  /** The route row to mark once the ping has been seen arriving. */
  const [toMark, setToMark] = useState<number | null>(null);

  const send = async () => {
    setRunning(true);
    try {
      const trace = await ping(ttl);
      const [row] = tracerouteRows([trace], 'client-1');
      const used = routesUsedToward(trace, SERVER_IP);
      setAnswer(row ? { ttl, row, used } : null);
      // The first router's row is marked to begin with, once the packet has
      // travelled: marking it at once showed that hop instead of the journey.
      setToMark(used[0]?.step ?? null);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (inFlight || toMark === null) return;
    engine.selectHop(toMark);
    setToMark(null);
  }, [engine, inFlight, toMark]);
  const shown = answer && !inFlight ? answer : null;

  return (
    <div style={LESSON_CARD} data-testid="ttl-ping">
      <div style={LESSON_LABEL}>{t('One ping, your TTL', 'TTL を選んで ping')}</div>
      <LessonPinned order={0}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="ttl-ping-down"
            aria-label={t('TTL one less', 'TTL を 1 減らす')}
            style={LESSON_BUTTON}
            disabled={ttl <= 1}
            onClick={() => setTtl((value) => Math.max(1, value - 1))}
          >
            −
          </button>
          <span data-testid="ttl-ping-value" style={{ fontFamily: 'monospace', minWidth: 56 }}>
            {`TTL ${ttl}`}
          </span>
          <button
            type="button"
            data-testid="ttl-ping-up"
            aria-label={t('TTL one more', 'TTL を 1 増やす')}
            style={LESSON_BUTTON}
            disabled={ttl >= MAX_TTL}
            onClick={() => setTtl((value) => Math.min(MAX_TTL, value + 1))}
          >
            +
          </button>
          <button
            type="button"
            data-testid="ttl-ping-send"
            style={LESSON_TEAL_BUTTON}
            disabled={running || isRecomputing}
            onClick={() => void send()}
          >
            {t(`ping Client → ${SERVER_IP}`, `Client から ${SERVER_IP} へ ping`)}
          </button>
        </div>
      </LessonPinned>
      {answer && inFlight ? (
        <p data-testid="ttl-ping-sending" role="status" style={{ margin: '10px 0 0' }}>
          {t('Sending… watch the diagram.', '送っています…図を見てください。')}
        </p>
      ) : null}
      {shown ? (
        <p
          data-testid="ttl-ping-answer"
          role="status"
          style={{ margin: '10px 0 0', fontFamily: 'monospace', fontSize: 12 }}
        >
          {`TTL ${shown.ttl}: ${shown.row.device ? `${shown.row.device} (${shown.row.address})` : '*'} — ${answerText(shown.row)}`}
        </p>
      ) : null}
      {shown ? <RoutesUsed used={shown.used} firstDevice={shown.row.device} /> : null}
    </div>
  );
}

/**
 * The route row each router used on the way to the Server, one button each;
 * the chosen router's row is marked in the route table (REQ-487).
 */
function RoutesUsed({
  used,
  firstDevice,
}: {
  used: readonly RouteUsed[];
  firstDevice: string | null;
}) {
  const t = useT();
  const { engine, state } = useSimulation();
  const selectedStep = state.selectedHop?.step ?? null;
  if (used.length === 0) {
    return (
      <p
        data-testid="ttl-ping-routes-none"
        style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--netlab-text-secondary)' }}
      >
        {t(
          `${firstDevice ?? 'The first router'} looked up no route: the TTL ran out there before it forwarded the ping.`,
          `${firstDevice ?? '最初のルータ'} は経路を引いていません。転送する前にそこで TTL が尽きました。`,
        )}
      </p>
    );
  }
  return (
    <div data-testid="ttl-ping-routes" style={{ marginTop: 8, display: 'grid', gap: 4 }}>
      <div style={{ fontSize: 12, color: 'var(--netlab-text-secondary)' }}>
        {t(
          'The route row each router used — choose one to mark it in the route table:',
          '各ルータが使った経路表の行 — 選ぶと経路表で印が付きます:',
        )}
      </div>
      {used.map((row) => {
        const hop = row.nextHop === 'direct' ? t('direct', '直結') : row.nextHop;
        const pressed = selectedStep === row.step;
        return (
          <button
            key={row.nodeId}
            type="button"
            data-testid={`ttl-ping-route-${row.nodeId}`}
            aria-pressed={pressed}
            onClick={() => engine.selectHop(row.step)}
            style={{
              ...LESSON_BUTTON,
              justifySelf: 'start',
              fontFamily: 'monospace',
              fontSize: 12,
              ...(pressed
                ? { outline: '2px solid var(--netlab-accent-green)', outlineOffset: 2 }
                : {}),
            }}
          >
            {pressed ? '✓ ' : ''}
            {t(
              `${row.label} used ${row.destination} → ${hop}`,
              `${row.label} は ${row.destination} → ${hop} の行を使用`,
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Runs the simulator's traceroute from the client and prints one row per probe. */
function TraceroutePanel({
  run: traceroute,
  inFlight,
}: {
  run: () => Promise<PacketTrace[]>;
  inFlight: boolean;
}) {
  const t = useT();
  const answerText = useAnswerText();
  const { isRecomputing } = useSimulation();
  const [rows, setRows] = useState<TracerouteRow[] | null>(null);
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    try {
      setRows(tracerouteRows(await traceroute(), 'client-1'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div style={LESSON_CARD} data-testid="traceroute">
      <div style={LESSON_LABEL}>{t('Traceroute', 'traceroute')}</div>
      <div
        style={{
          color: 'var(--netlab-text-secondary)',
          fontFamily: 'monospace',
          fontSize: 12,
          lineHeight: 1.6,
          marginBottom: 10,
        }}
      >
        {t(
          `Traceroute sends probes toward ${SERVER_IP} with TTL 1, then 2, then 3. Each router takes one off the TTL; the router where it reaches 0 drops the probe and answers ICMP "time exceeded", so each probe reveals one more router. The server answers the last probe itself. This simulator probes with ICMP echo, as Windows tracert does; Unix traceroute sends UDP by default.`,
          `traceroute は ${SERVER_IP} へ TTL 1、2、3 と増やしながら調査パケットを送ります。ルータは TTL を 1 ずつ減らし、0 になったルータがパケットを捨てて ICMP「時間超過 (time exceeded)」を返すので、調査パケット 1 つごとにルータが 1 台ずつ分かります。最後の調査パケットにはサーバ自身が応答します。このシミュレータは Windows の tracert と同じく ICMP エコーで調べます。Unix の traceroute は既定では UDP を送ります。`,
        )}
      </div>
      <LessonPinned order={1}>
        <button
          type="button"
          data-testid="traceroute-run"
          style={LESSON_TEAL_BUTTON}
          disabled={running || isRecomputing}
          onClick={() => void run()}
        >
          {`traceroute Client → ${SERVER_IP}`}
        </button>
      </LessonPinned>
      {rows && inFlight ? (
        <p data-testid="traceroute-sending" role="status" style={{ margin: '10px 0 0' }}>
          {t('Sending… watch the diagram.', '送っています…図を見てください。')}
        </p>
      ) : null}
      {rows && !inFlight ? (
        <ol
          data-testid="traceroute-rows"
          style={{
            margin: '10px 0 0',
            paddingLeft: 0,
            listStyle: 'none',
            fontFamily: 'monospace',
            fontSize: 12,
            color: 'var(--netlab-text-primary)',
            display: 'grid',
            gap: 4,
          }}
        >
          {rows.map((row) => (
            <li key={row.ttl} data-testid={`traceroute-row-${row.ttl}`}>
              {`TTL ${row.ttl}: ${row.device ? `${row.device} (${row.address})` : '*'} — ${answerText(row)}`}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
