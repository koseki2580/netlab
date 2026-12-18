import { useState } from 'react';
import DemoShell from '../DemoShell';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import {
  LessonCanvas,
  LessonNote,
  LessonPanel,
  LessonPinned,
  LessonSplit,
  LessonStepBar,
} from '../components/LessonPanel';
import { StepControls } from '../../src/components/simulation/StepControls';
import { FailureTogglePanel } from '../../src/components/simulation/FailureTogglePanel';
import { SimulationControls } from '../../src/components/simulation/SimulationControls';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { TopologyEditor } from '../../src/editor/components/TopologyEditor';
import { FailureProvider, useFailure } from '../../src/simulation/FailureContext';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { EditorTopology } from '../../src/editor/types';
import type { InFlightPacket } from '../../src/types/packets';
import type { NetworkTopology } from '../../src/types/topology';
import { readDemoEmbedParams } from '../embedParams';
import { useViewport } from '../../src/utils/useViewport';
import { TraceInspectorColumn } from '../simulation/TraceInspectorColumn';
import { useT } from '../localeContext';

type DemoEmbedProviderProps = Pick<
  ReturnType<typeof readDemoEmbedParams>,
  'embedMode' | 'parentOrigin'
>;

type TabId = 'editor' | 'simulation' | 'failure' | 'trace';

const TABS: { id: TabId; label: string; labelJa: string }[] = [
  { id: 'editor', label: 'Editor', labelJa: 'エディタ' },
  { id: 'simulation', label: 'Step Simulation', labelJa: 'ステップ実行' },
  { id: 'failure', label: 'Failure Injection', labelJa: '障害の注入' },
  { id: 'trace', label: 'Trace Inspector', labelJa: 'トレースの確認' },
];

const INITIAL_TOPOLOGY: EditorTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 300, y: 40 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 300, y: 180 },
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
          {
            id: 'eth2',
            name: 'eth2',
            ipAddress: '172.17.0.1',
            prefixLength: 30,
            macAddress: '00:00:00:01:00:02',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.0.0/30', nextHop: 'direct' },
          { destination: '172.17.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: '172.16.0.2' },
          { destination: '0.0.0.0/0', nextHop: '172.17.0.2' },
        ],
      },
    },
    {
      id: 'router-2',
      type: 'router',
      position: { x: 140, y: 340 },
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
          { destination: '0.0.0.0/0', nextHop: '172.16.0.1' },
        ],
      },
    },
    {
      id: 'router-3',
      type: 'router',
      position: { x: 460, y: 340 },
      data: {
        label: 'R-3',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '172.17.0.2',
            prefixLength: 30,
            macAddress: '00:00:00:03:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.2',
            prefixLength: 24,
            macAddress: '00:00:00:03:00:01',
          },
        ],
        staticRoutes: [
          { destination: '172.17.0.0/30', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.17.0.1' },
          { destination: '0.0.0.0/0', nextHop: '172.17.0.1' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 300, y: 500 },
      data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'router-1' },
    { id: 'e2', source: 'router-1', target: 'router-2' },
    { id: 'e3', source: 'router-1', target: 'router-3' },
    { id: 'e4', source: 'router-2', target: 'server-1' },
    { id: 'e5', source: 'router-3', target: 'server-1' },
  ],
};

export const ALL_IN_ONE_INITIAL_TOPOLOGY = INITIAL_TOPOLOGY;

function TabBar({ activeTab, onChange }: { activeTab: TabId; onChange: (tab: TabId) => void }) {
  const t = useT();
  // On a phone the four tabs share the width, each a thumb's height (REQ-765).
  const { isNarrow } = useViewport();
  return (
    <div
      style={{
        display: 'flex',
        background: 'var(--netlab-bg-primary)',
        borderBottom: '1px solid var(--netlab-bg-surface)',
        flexShrink: 0,
      }}
    >
      {TABS.map((tab) => (
        <button
          key={tab.id}
          data-testid={`all-in-one-tab-${tab.id}`}
          onClick={() => onChange(tab.id)}
          style={{
            padding: isNarrow ? '4px 2px' : '8px 18px',
            ...(isNarrow ? { flex: '1 1 0', minWidth: 0, minHeight: 44 } : {}),
            background: activeTab === tab.id ? 'var(--netlab-bg-elevated)' : 'transparent',
            border: 'none',
            borderBottom:
              activeTab === tab.id
                ? '2px solid var(--netlab-accent-blue)'
                : '2px solid transparent',
            color:
              activeTab === tab.id ? 'var(--netlab-text-primary)' : 'var(--netlab-text-secondary)',
            fontFamily: 'monospace',
            fontSize: 12,
            cursor: 'pointer',
            transition: 'color 0.15s, background 0.15s',
          }}
          onMouseEnter={(event) => {
            if (activeTab !== tab.id) {
              (event.currentTarget as HTMLButtonElement).style.color =
                'var(--netlab-text-secondary)';
            }
          }}
          onMouseLeave={(event) => {
            if (activeTab !== tab.id) {
              (event.currentTarget as HTMLButtonElement).style.color =
                'var(--netlab-text-secondary)';
            }
          }}
        >
          {t(tab.label, tab.labelJa)}
        </button>
      ))}
    </div>
  );
}

/**
 * A flow's session id is its position among the packets a tab has sent —
 * `flow-1`, `flow-2` — rather than a random UUID. The flow list names a trace
 * by its session, so the first packet reads the same on every tab instead of
 * a different hash each time.
 */
function makePacket(topology: NetworkTopology, flowNumber = 1): InFlightPacket | null {
  const client = topology.nodes.find((node) => node.data.role === 'client');
  const server = topology.nodes.find((node) => node.data.role === 'server');
  if (!client || !server) return null;

  const srcIp = client.data.ip ?? '0.0.0.0';
  const dstIp = server.data.ip ?? '0.0.0.0';

  return {
    id: `pkt-${Date.now()}`,
    sessionId: `flow-${flowNumber}`,
    srcNodeId: client.id,
    dstNodeId: server.id,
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
          flags: { syn: true, ack: false, fin: false, rst: false, psh: false, urg: false },
          payload: { layer: 'raw', data: 'GET / HTTP/1.1' },
        },
      },
    },
    currentDeviceId: client.id,
    ingressPortId: '',
    path: [],
    timestamp: Date.now(),
  };
}

export function toSimulationTopology(topology: EditorTopology): NetworkTopology {
  return {
    nodes: topology.nodes,
    edges: topology.edges,
    areas: [],
    routeTables: new Map(),
  };
}

function EditorTab({
  topology,
  onChange,
}: {
  topology: EditorTopology;
  onChange: (nextTopology: EditorTopology) => void;
}) {
  return (
    // On a phone the editor puts its canvas full width, its panels under it (REQ-763, REQ-777).
    <div style={{ width: '100%', height: '100%' }}>
      <TopologyEditor
        initialTopology={topology}
        onTopologyChange={onChange}
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
}

/**
 * The share of a phone's height the Step, Failure and Trace diagrams keep:
 * two rows of devices, their names readable over the action bar (REQ-765).
 */
const PINNED_SHARE = 0.46;

/** The blue send button of the Step and Failure tabs. */
const SEND_STYLE: React.CSSProperties = {
  padding: '6px 14px',
  background: '#1d4ed8',
  color: '#fff',
  border: 'none',
  borderRadius: 5,
  cursor: 'pointer',
  fontFamily: 'monospace',
  fontSize: 12,
};

function SimulationTabInner() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { sendPacket } = useSimulation();
  // Nothing is sent until the learner sends (REQ-764): the tab used to send a
  // packet as it opened, so the run had happened before anyone looked.
  const [sentCount, setSentCount] = useState(0);
  const handleSend = () => {
    const packet = makePacket(topology, sentCount + 1);
    setSentCount((count) => count + 1);
    if (!packet) return;
    void sendPacket(packet);
  };

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} pinnedShare={PINNED_SHARE}>
        <LessonNote style={{ position: 'absolute', top: 12, left: 12 }}>
          <LessonPinned>
            <button
              data-testid="all-in-one-simulation-send"
              onClick={handleSend}
              style={SEND_STYLE}
            >
              {t('Send a packet: Client → Server', 'パケットを送る：Client → Server')}
            </button>
          </LessonPinned>
        </LessonNote>
      </LessonCanvas>
      <LessonStepBar />
      <LessonPanel
        defaultWidth={380}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <StepControls />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

function SimulationTab({
  topology,
  sandboxEnabled,
  embedParams,
}: {
  topology: NetworkTopology;
  sandboxEnabled: boolean;
  embedParams: DemoEmbedProviderProps;
}) {
  return (
    <NetlabProvider
      topology={topology}
      sandboxEnabled={sandboxEnabled}
      {...(sandboxEnabled ? { sandboxControlMode: 'sandbox-owns' as const } : {})}
      {...embedParams}
    >
      <SimulationProvider>
        <SimulationTabInner />
      </SimulationProvider>
    </NetlabProvider>
  );
}

function FailureTabInner() {
  const t = useT();
  const { sendPacket } = useSimulation();
  const { topology } = useNetlabContext();
  const { failureState } = useFailure();

  const [sentCount, setSentCount] = useState(0);
  const handleSend = () => {
    const packet = makePacket(topology, sentCount + 1);
    setSentCount((count) => count + 1);
    if (!packet) return;
    void sendPacket(packet);
  };

  const downCount =
    failureState.downNodeIds.size +
    failureState.downEdgeIds.size +
    failureState.downInterfaceIds.size;

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} pinnedShare={PINNED_SHARE}>
        <LessonNote
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <LessonPinned>
            <button data-testid="all-in-one-failure-send" onClick={handleSend} style={SEND_STYLE}>
              {t('Send Packet', 'パケットを送る')}
            </button>
          </LessonPinned>
          {downCount > 0 && (
            <span
              style={{ fontSize: 11, color: 'var(--netlab-accent-red)', fontFamily: 'monospace' }}
            >
              {t(
                `${downCount} failure${downCount > 1 ? 's' : ''} active`,
                `障害が ${downCount} 件起きています`,
              )}
            </span>
          )}
        </LessonNote>
      </LessonCanvas>
      <LessonStepBar step={false} />
      <LessonPanel
        defaultWidth={300}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
          <FailureTogglePanel />
        </div>
        <div style={{ height: 1, background: 'var(--netlab-bg-surface)', flexShrink: 0 }} />
        <div style={{ flex: 1, overflowY: 'auto' }}>
          <StepControls />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

function FailureTab({
  topology,
  sandboxEnabled,
  embedParams,
}: {
  topology: NetworkTopology;
  sandboxEnabled: boolean;
  embedParams: DemoEmbedProviderProps;
}) {
  return (
    <NetlabProvider
      topology={topology}
      sandboxEnabled={sandboxEnabled}
      {...(sandboxEnabled ? { sandboxControlMode: 'sandbox-owns' as const } : {})}
      {...embedParams}
    >
      <FailureProvider>
        <SimulationProvider>
          <FailureTabInner />
        </SimulationProvider>
      </FailureProvider>
    </NetlabProvider>
  );
}

function TraceTabInner() {
  // Nothing is sent until the learner presses Send Packet (REQ-764).
  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} pinnedShare={PINNED_SHARE} />
      <LessonPanel
        defaultWidth={420}
        maxWidth={700}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <TraceInspectorColumn />
          {/* On a phone the controls stand under the diagram they drive. */}
          <LessonPinned>
            <SimulationControls />
          </LessonPinned>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

function TraceTab({
  topology,
  sandboxEnabled,
  embedParams,
}: {
  topology: NetworkTopology;
  sandboxEnabled: boolean;
  embedParams: DemoEmbedProviderProps;
}) {
  return (
    <NetlabProvider
      topology={topology}
      sandboxEnabled={sandboxEnabled}
      {...(sandboxEnabled ? { sandboxControlMode: 'sandbox-owns' as const } : {})}
      {...embedParams}
    >
      <SimulationProvider>
        <TraceTabInner />
      </SimulationProvider>
    </NetlabProvider>
  );
}

export default function AllInOneDemo() {
  const sandboxEnabled = new URLSearchParams(window.location.search).get('sandbox') === '1';
  const { embedded, embedMode, parentOrigin } = readDemoEmbedParams();
  const embedParams = {
    ...(embedMode !== undefined ? { embedMode } : {}),
    ...(parentOrigin !== undefined ? { parentOrigin } : {}),
  };
  const [activeTab, setActiveTab] = useState<TabId>(sandboxEnabled ? 'simulation' : 'editor');
  const [topology, setTopology] = useState<EditorTopology>(INITIAL_TOPOLOGY);
  const simulationTopology = toSimulationTopology(topology);

  return (
    <DemoShell
      title="All-in-One"
      desc="Edit topology, run simulation, inject failures, and inspect traces in one place"
      embedded={embedded}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <TabBar activeTab={activeTab} onChange={setActiveTab} />
        <div style={{ flex: 1, overflow: 'hidden' }}>
          {activeTab === 'editor' && <EditorTab topology={topology} onChange={setTopology} />}
          {activeTab === 'simulation' && (
            <SimulationTab
              key="simulation"
              topology={simulationTopology}
              sandboxEnabled={sandboxEnabled}
              embedParams={embedParams}
            />
          )}
          {activeTab === 'failure' && (
            <FailureTab
              key="failure"
              topology={simulationTopology}
              sandboxEnabled={sandboxEnabled}
              embedParams={embedParams}
            />
          )}
          {activeTab === 'trace' && (
            <TraceTab
              key="trace"
              topology={simulationTopology}
              sandboxEnabled={sandboxEnabled}
              embedParams={embedParams}
            />
          )}
        </div>
      </div>
    </DemoShell>
  );
}
