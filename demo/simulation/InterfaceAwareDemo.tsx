import { useT } from '../localeContext';
import { useEffect, useState, type CSSProperties } from 'react';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { HopInspector } from '../../src/components/simulation/HopInspector';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { TraceSummary } from '../../src/components/simulation/TraceSummary';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { PacketTrace } from '../../src/types/simulation';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { LessonChallenges } from '../components/LessonChallenges';
import { diagramNotesCss } from '../exercises/ui/diagramNotes';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { useViewport } from '../../src/utils/useViewport';
import { LessonText, PredictAndSend } from '../networking/PredictAndSend';
import {
  EXIT_OPTIONS,
  INTERFACE_AWARE_DESTINATIONS,
  exitAnswer,
  exitWhy,
  interfaceAwareChallenges,
  interfaceAwareLessonActions,
  interfaceAwareObservation,
} from './interfaceAwareChallenges';

export const INTERFACE_AWARE_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-a',
      type: 'client',
      position: { x: 80, y: 160 },
      data: {
        label: 'Client A',
        role: 'client',
        layerId: 'l7',
        ip: '192.168.1.10',
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 340, y: 240 },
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
      id: 'client-b',
      type: 'client',
      position: { x: 600, y: 320 },
      data: {
        label: 'Client B',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.0.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-a', target: 'router-1' },
    { id: 'e2', source: 'router-1', target: 'client-b' },
  ],
  areas: [],
  routeTables: new Map(),
};

function findFirstRouterHopIndex(
  topology: NetworkTopology,
  traces: PacketTrace[],
  traceId: string | null,
): number {
  if (!traceId) return -1;
  const trace = traces.find((item) => item.packetId === traceId);
  if (!trace) return -1;

  // The router's own hop on the packet (forward or deliver), not an ARP exchange beside it.
  return trace.hops.findIndex((hop) => {
    if (hop.event !== 'forward' && hop.event !== 'deliver') return false;
    const node = topology.nodes.find((candidate) => candidate.id === hop.nodeId);
    return node?.data.role === 'router';
  });
}

const addressOf = (nodeId: 'client-a' | 'client-b') =>
  nodeId === 'client-a' ? '192.168.1.10' : '10.0.0.10';

const SELECT: CSSProperties = {
  fontFamily: 'monospace',
  fontSize: 16,
  minHeight: 44,
  maxWidth: '100%',
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-primary)',
  border: '1px solid var(--netlab-border-strong)',
  borderRadius: 6,
};

function InterfaceAwareDemoInner() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, state, sendPacket } = useSimulation();
  const [sender, setSender] = useState<'client-a' | 'client-b'>('client-a');
  const [dstIp, setDstIp] = useState<string>(addressOf('client-b'));
  // The learner's send on screen; `id` once the engine has made its trace.
  const [run, setRun] = useState<{ id: string | null } | null>(null);
  const { isNarrow } = useViewport();
  const inFlight = useJourneyInFlight();
  const trace = run ? state.traces.find((candidate) => candidate.packetId === run.id) : undefined;
  const revealed = trace !== undefined && !inFlight;
  const sending = run !== null && !revealed;
  const observation = { trace: trace ?? null, topology };

  const choose = (nextSender: 'client-a' | 'client-b', nextDstIp: string) => {
    setRun(null);
    setSender(nextSender);
    // A client has nothing to learn from sending to itself.
    const own = addressOf(nextSender);
    setDstIp(
      nextDstIp === own
        ? addressOf(nextSender === 'client-a' ? 'client-b' : 'client-a')
        : nextDstIp,
    );
  };
  // Each send keeps the earlier traces; the same send the challenge tests call.
  const send = async () => {
    setRun({ id: null });
    await interfaceAwareLessonActions(engine, topology, sendPacket).sendTo(sender, dstIp);
    setRun({ id: engine.getState().currentTraceId });
  };
  // Once the packet has been watched, R1's hop is opened: its interfaces are what was asked.
  const revealedId = revealed ? trace.packetId : null;
  useEffect(() => {
    if (revealedId === null) return;
    const now = engine.getState();
    const step = findFirstRouterHopIndex(topology, now.traces, revealedId);
    if (step >= 0) engine.selectHop(step);
  }, [engine, revealedId, topology]);

  return (
    <LessonSplit pinned>
      <LessonCanvas
        canvas={
          <>
            {!isNarrow && (
              <style>{diagramNotesCss(topology, '[data-testid="netlab-canvas"]')}</style>
            )}
            <NetlabCanvas />
          </>
        }
      />

      <LessonPanel
        defaultWidth={420}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ display: 'grid', gap: 12, padding: 12, alignContent: 'start' }}>
          <LessonText testId="lesson-brief">
            {t(
              'R1 has two interfaces: eth0 (192.168.1.1) on Client A’s network and eth1 (10.0.0.1) on Client B’s. Choose who sends and to which address, predict what R1 does, and send.',
              'R1 にはインタフェースが 2 つあります。Client A のネットワーク側が eth0（192.168.1.1）、Client B の側が eth1（10.0.0.1）です。送信元と宛先を選び、R1 がどうするかを予想してから送ってください。',
            )}
          </LessonText>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
              {t('From', '送信元')}
              <select
                data-testid="interface-sender"
                value={sender}
                disabled={sending}
                onChange={(event) => choose(event.target.value as 'client-a' | 'client-b', dstIp)}
                style={SELECT}
              >
                <option value="client-a">Client A</option>
                <option value="client-b">Client B</option>
              </select>
            </label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
              {t('To', '宛先')}
              <select
                data-testid="interface-destination"
                value={dstIp}
                disabled={sending}
                onChange={(event) => choose(sender, event.target.value)}
                style={SELECT}
              >
                {INTERFACE_AWARE_DESTINATIONS.filter((entry) => entry.nodeId !== sender).map(
                  (entry) => (
                    <option key={entry.ip} value={entry.ip}>
                      {`${entry.ip} (${entry.label})`}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
          <PredictAndSend
            key={`${sender} ${dstIp}`}
            prefix="interface"
            questions={[
              {
                id: 'exit',
                question: {
                  en: 'Which interface does R1 send this packet out of?',
                  ja: 'R1 はこのパケットをどのインタフェースから送り出すでしょう？',
                },
                options: EXIT_OPTIONS,
                answer: exitAnswer(observation),
              },
            ]}
            sendLabel={{ en: 'Send', ja: '送る' }}
            onSend={() => void send()}
            onAgain={() => setRun(null)}
            revealed={revealed}
            sending={sending}
            why={exitWhy(observation)}
          />
          <LessonChallenges
            lessonId="interface-aware"
            pending={sending}
            challenges={interfaceAwareChallenges(interfaceAwareObservation(state, topology))}
          />
          {/* The record of the packet, once it has been seen to arrive. */}
          {revealed && (
            <>
              <TraceSummary holdUnreached />
              <div
                data-testid="lesson-trace-timeline"
                style={{
                  background: 'var(--netlab-bg-panel)',
                  border: '1px solid var(--netlab-border-subtle)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <PacketTimeline holdUnreached />
              </div>
              <div data-testid="lesson-hop-details" style={{ overflowX: 'auto' }}>
                <HopInspector holdUnreached />
              </div>
            </>
          )}
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function InterfaceAwareDemo() {
  return (
    <DemoShell
      title="Interface-Aware Forwarding"
      desc="Inspect which router interface is chosen for each direction of a two-subnet packet trace"
    >
      <NetlabProvider topology={INTERFACE_AWARE_TOPOLOGY}>
        <SimulationProvider>
          <InterfaceAwareDemoInner />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
