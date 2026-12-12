import { useT } from '../localeContext';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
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
import {
  INTERFACE_AWARE_DESTINATIONS,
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

const BTN: CSSProperties = {
  padding: '5px 12px',
  border: 'none',
  borderRadius: 5,
  cursor: 'pointer',
  fontSize: 12,
  fontFamily: 'monospace',
  fontWeight: 'bold',
};

const BTN_PRIMARY: CSSProperties = {
  ...BTN,
  background: 'var(--netlab-accent-blue)',
  color: '#fff',
};

const BTN_SECONDARY: CSSProperties = {
  ...BTN,
  background: 'var(--netlab-border)',
  color: 'var(--netlab-text-primary)',
};

const BTN_DISABLED: CSSProperties = {
  ...BTN,
  background: 'var(--netlab-bg-surface)',
  color: 'var(--netlab-text-faint)',
  cursor: 'not-allowed',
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

function InterfaceAwareDemoControls() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, state, sendPacket } = useSimulation();
  const didAutoSend = useRef(false);
  const [sender, setSender] = useState<'client-a' | 'client-b'>('client-b');
  const [dstIp, setDstIp] = useState<string>(INTERFACE_AWARE_DESTINATIONS[0].ip);

  const selectRouterHop = () => {
    const nextState = engine.getState();
    const routerHopIndex = findFirstRouterHopIndex(
      topology,
      nextState.traces,
      nextState.currentTraceId,
    );
    if (routerHopIndex >= 0) {
      engine.selectHop(routerHopIndex);
    }
  };

  // Each send keeps the earlier traces; the same send the challenge tests call.
  const sendTo = async (srcNodeId: string, address: string) => {
    await interfaceAwareLessonActions(engine, topology, sendPacket).sendTo(srcNodeId, address);
    selectRouterHop();
  };

  useEffect(() => {
    if (didAutoSend.current || state.status !== 'idle') return;
    didAutoSend.current = true;
    void sendTo('client-a', '10.0.0.10');
  }, [state.status]);

  const senderIp = topology.nodes.find((node) => node.id === sender)?.data.ip;
  const sendDisabled = senderIp === dstIp;
  const SELECT: CSSProperties = { fontFamily: 'monospace', fontSize: 12, minHeight: 32 };

  const resetDisabled = state.status === 'idle';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        background: 'var(--netlab-bg-surface)',
        borderTop: '1px solid var(--netlab-border)',
        flexShrink: 0,
        flexWrap: 'wrap',
      }}
    >
      <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
        {t('From', '送信元')}
        <select
          data-testid="interface-sender"
          value={sender}
          onChange={(event) => setSender(event.target.value as 'client-a' | 'client-b')}
          style={SELECT}
        >
          <option value="client-a">Client A</option>
          <option value="client-b">Client B</option>
        </select>
      </label>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
        {t('To', '宛先')}
        <select
          data-testid="interface-destination"
          value={dstIp}
          onChange={(event) => setDstIp(event.target.value)}
          style={SELECT}
        >
          {INTERFACE_AWARE_DESTINATIONS.map((entry) => (
            <option key={entry.ip} value={entry.ip}>
              {`${entry.ip} (${entry.label})`}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        data-testid="interface-send"
        disabled={sendDisabled}
        onClick={() => void sendTo(sender, dstIp)}
        style={sendDisabled ? BTN_DISABLED : BTN_PRIMARY}
      >
        {t('Send', '送る')}
      </button>
      <button
        type="button"
        onClick={() => engine.reset()}
        disabled={resetDisabled}
        style={resetDisabled ? BTN_DISABLED : BTN_SECONDARY}
      >
        {t('Reset', 'リセット')}
      </button>

      <div
        style={{
          marginLeft: 'auto',
          fontFamily: 'monospace',
          fontSize: 11,
          color: 'var(--netlab-text-muted)',
        }}
      >
        {state.status === 'idle' && t('Loading initial trace', '最初の通信を読み込み中')}
        {state.status === 'paused' &&
          state.currentStep === -1 &&
          t(
            'Router hop selected automatically for interface inspection',
            'インタフェースを確かめられるよう、ルータのホップを自動で選んでいます',
          )}
        {state.status === 'paused' &&
          state.currentStep >= 0 &&
          t(
            `Paused - hop ${state.currentStep + 1}`,
            `一時停止 — ${state.currentStep + 1} ホップ目`,
          )}
        {state.status === 'running' &&
          t(`Running - hop ${state.currentStep + 1}`, `実行中 — ${state.currentStep + 1} ホップ目`)}
        {state.status === 'done' && t('Done', '完了')}
      </div>
    </div>
  );
}

/** Goals reached by what the engine did with the last send; shown from the start. */
function InterfaceAwareChallenges() {
  const { topology } = useNetlabContext();
  const { state } = useSimulation();
  return (
    <LessonChallenges
      lessonId="interface-aware"
      challenges={interfaceAwareChallenges(interfaceAwareObservation(state, topology))}
    />
  );
}

function InterfaceAwareDemoInner() {
  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />

      <LessonPanel
        defaultWidth={420}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: 12,
            }}
          >
            <TraceSummary />
            <InterfaceAwareChallenges />

            <div
              style={{
                flex: 1,
                minHeight: 0,
                background: 'var(--netlab-bg-panel)',
                border: '1px solid var(--netlab-border-subtle)',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <PacketTimeline />
            </div>

            <div style={{ flex: 2, minHeight: 0 }}>
              <HopInspector />
            </div>
          </div>

          <InterfaceAwareDemoControls />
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
