import { useMemo, useState } from 'react';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { AreaLegend } from '../../src/components/controls/AreaLegend';
import { RouteTablePanel } from '../../src/components/controls/RouteTable';
import { PacketViewerPanel } from '../../src/components/simulation/PacketViewer';
import { useViewport } from '../../src/utils/useViewport';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { SimulationControls } from '../../src/components/simulation/SimulationControls';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { SimulationOverlayDock } from '../../src/components/simulation/SimulationOverlayDock';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import type { NetworkTopology } from '../../src/types/topology';
import type { NetworkArea } from '../../src/types/areas';
import { encodeTopology, decodeTopology } from '../../src/utils/topology-url';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import DemoShell from '../DemoShell';
import { readLearningLocale } from '../learning/learningLocale';
import { useT } from '../localeContext';
import { isNeighborLookupHop } from '../../src/types/simulation';

// ────────────────────────────────────────────────
// Demo topology: Client → SW-1 → Router → SW-2 → Server
//   Client's network: 10.0.0.0/24  (Client, SW-1)
//   Server's network: 203.0.113.0/24 (SW-2, Server)
//   Router straddles both areas
// ────────────────────────────────────────────────

/**
 * What the two areas are called. They were "Private Network" and "Public
 * Network", and the packet's sender, 10.0.0.10, reached the "public" side
 * unchanged, on the lesson before the one that says a private address is
 * rewritten on its way out. This lesson is about routing between two networks,
 * so the areas are named for whose network each is. The area ids and types
 * are kept: a shared link and the area colours depend on them.
 */
export const AREA_NAMES: Readonly<Record<'en' | 'ja', Readonly<Record<string, string>>>> = {
  en: { private: "Client's network", public: "Server's network" },
  ja: { private: 'Client のネットワーク', public: 'Server のネットワーク' },
};

function namedAreas(topology: NetworkTopology, locale: 'en' | 'ja'): NetworkTopology {
  return {
    ...topology,
    areas: topology.areas.map((area) => ({
      ...area,
      name: AREA_NAMES[locale][area.id] ?? area.name,
    })),
  };
}

const AREAS: NetworkArea[] = [
  {
    id: 'private',
    name: "Client's network",
    type: 'private',
    subnet: '10.0.0.0/24',
    devices: ['client-1', 'switch-1'],
    visualConfig: { x: 20, y: 40, width: 380, height: 340 },
  },
  {
    id: 'public',
    name: "Server's network",
    type: 'public',
    subnet: '203.0.113.0/24',
    devices: ['switch-2', 'server-1'],
    visualConfig: { x: 620, y: 40, width: 380, height: 340 },
  },
];

const INITIAL_TOPOLOGY: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 60, y: 170 },
      data: {
        label: 'Client',
        role: 'client',
        layerId: 'l7',
        ip: '10.0.0.10',
        areaId: 'private',
      },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 240, y: 170 },
      data: {
        label: 'SW-1',
        role: 'switch',
        layerId: 'l2',
        areaId: 'private',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:01:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:01:00:01' },
        ],
      },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 440, y: 170 },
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
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
        ],
      },
    },
    {
      id: 'switch-2',
      type: 'switch',
      position: { x: 640, y: 170 },
      data: {
        label: 'SW-2',
        role: 'switch',
        layerId: 'l2',
        areaId: 'public',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:03:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:03:00:01' },
        ],
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 840, y: 170 },
      data: {
        label: 'Server',
        role: 'server',
        layerId: 'l7',
        ip: '203.0.113.10',
        areaId: 'public',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'switch-1', type: 'smoothstep' },
    { id: 'e2', source: 'switch-1', target: 'router-1', type: 'smoothstep' },
    { id: 'e3', source: 'router-1', target: 'switch-2', type: 'smoothstep' },
    { id: 'e4', source: 'switch-2', target: 'server-1', type: 'smoothstep' },
  ],
  areas: AREAS,
  routeTables: new Map(),
};

export const CLIENT_SERVER_INITIAL_TOPOLOGY = INITIAL_TOPOLOGY;

/**
 * The same network arranged for a phone. Five devices in one row fitted to
 * 390px are drawn at a third of their size, and below 55% the canvas folds
 * each area into a chip: the lesson opened with no Client, switch or Server
 * to look at. In two staggered rows the drawing is half as wide, so it is
 * fitted large enough to stay open and to be read.
 */
const NARROW_POSITIONS: Readonly<Record<string, { x: number; y: number }>> = {
  'client-1': { x: 0, y: 0 },
  'switch-1': { x: 100, y: 130 },
  'router-1': { x: 200, y: 0 },
  'switch-2': { x: 300, y: 130 },
  'server-1': { x: 400, y: 0 },
};
const NARROW_AREA_X: Readonly<Record<string, number>> = { private: -12, public: 288 };

/** Below this window width the row of five no longer fits beside the panel. */
const COMPACT_BELOW = 1500;

const NARROW_TOPOLOGY: NetworkTopology = {
  ...INITIAL_TOPOLOGY,
  nodes: INITIAL_TOPOLOGY.nodes.map((node) => ({
    ...node,
    position: NARROW_POSITIONS[node.id] ?? node.position,
  })),
  areas: AREAS.map((area) => ({
    ...area,
    visualConfig: { x: NARROW_AREA_X[area.id] ?? 0, y: -36, width: 204, height: 268 },
  })),
};

/**
 * Inside the shell, so it is said in the learner's language: written in the
 * page component it sat outside the shell's locale and stayed English.
 */
function CopyLinkButton({ topology }: { topology: NetworkTopology }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const { isNarrow } = useViewport();

  const handleCopyLink = () => {
    const qs = encodeTopology(topology);
    const url = `${location.origin}${location.pathname}${qs}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <button
      data-testid="client-server-copy-link"
      aria-label={t('Copy a link to this network', 'このネットワークへのリンクをコピー')}
      onClick={handleCopyLink}
      style={{
        padding: '5px 14px',
        background: copied ? '#16a34a' : 'var(--netlab-bg-elevated)',
        color: copied ? '#fff' : 'var(--netlab-text-primary)',
        border: 'none',
        borderRadius: 6,
        cursor: 'pointer',
        fontSize: 13,
        fontFamily: 'monospace',
        transition: 'background 0.2s',
        whiteSpace: 'nowrap',
        ...(isNarrow ? { minHeight: 44, minWidth: 44, padding: '5px 8px' } : {}),
      }}
    >
      {/* The toolbar has one row on a phone, so only the mark goes there; the
          button's name says the rest. */}
      {copied
        ? isNarrow
          ? '✓'
          : t('✓ Copied!', '✓ コピーしました')
        : isNarrow
          ? '🔗'
          : t('🔗 Copy Link', '🔗 リンクをコピー')}
    </button>
  );
}

/**
 * What this lesson is showing, in words. The page used to be a timeline and a
 * route table with no sentence at all, and learners answered the routing
 * question by piecing together the course and other lessons.
 */
function ClientServerBrief() {
  const t = useT();
  const { state } = useSimulation();
  const trace = state.traces[state.traces.length - 1];
  // Said once the packet has been seen to arrive, not while it is on its way.
  const inFlight = useJourneyInFlight();
  const arrived =
    trace?.status === 'delivered' &&
    (state.currentStep < 0 ? !inFlight : state.currentStep >= trace.hops.length - 1);
  // The devices the packet passed, each once and in order; the router's own
  // address lookup (ARP) happens beside the path, not along it.
  const route: string[] = [];
  for (const hop of trace?.hops ?? []) {
    if (isNeighborLookupHop(hop)) continue;
    if (route[route.length - 1] !== hop.nodeLabel) route.push(hop.nodeLabel);
  }
  return (
    <div
      data-testid="lesson-brief"
      style={{
        padding: '10px 12px',
        borderBottom: '1px solid var(--netlab-bg-surface)',
        fontSize: 13,
        lineHeight: 1.7,
        color: 'var(--netlab-text-primary)',
      }}
    >
      <div style={{ color: 'var(--netlab-text-secondary)', fontWeight: 700 }}>
        {t('Crossing a router', 'ルータを越える通信')}
      </div>
      <div
        data-testid="lesson-lead"
        style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.6, margin: '2px 0 6px' }}
      >
        {t(
          'To reach another network, a packet first goes to the router: the way out.',
          '別のネットワークへ送るときは、まず出口のルータに渡します。',
        )}
      </div>
      <div>
        {t(
          'The Client and the Server are on different networks. The Client cannot deliver directly, so it hands the packet to the router R-1 (10.0.0.1). That way out is called the default gateway.',
          'Client と Server は、別々のネットワークにいます。直接は届けられないので、出口のルータ R-1（10.0.0.1）に渡します。この出口を「デフォルトゲートウェイ」と呼びます。',
        )}
      </div>
      <div style={{ marginTop: 6 }}>
        {t(
          'R-1 picks the row of its route table (its list of destinations) that matches 203.0.113.10, and sends the packet out on that side.',
          'R-1 は経路表（行き先の一覧）から 203.0.113.10 に合う行を選び、その側へ送り出します。',
        )}
      </div>
      {arrived ? (
        <div
          data-testid="client-server-result"
          style={{ marginTop: 8, fontWeight: 700, color: 'var(--netlab-accent-green)' }}
        >
          {t(
            `Delivered: ${route.join(' → ')}. The packet crossed the router R-1 and reached the Server on the other network.`,
            `届きました：${route.join(' → ')}。ルータ R-1 を越えて、別のネットワークの Server に着きました。`,
          )}
        </div>
      ) : null}
      {/* What this lesson leaves to later ones, so that what it shows is not
          taken for the whole of a real exchange. */}
      <div
        data-testid="client-server-scope"
        style={{ marginTop: 6, color: 'var(--netlab-text-secondary)' }}
      >
        {t(
          "This lesson shows one thing: a packet crossing a router. It sends only the first message of an exchange, and no reply. It does not rewrite the sender's address either; that is NAT, which has its own lesson.",
          'このレッスンで見るのは、パケットがルータを越えるところだけです。送るのは通信の最初の 1 通だけで、返事は出てきません。送り主の住所の書き換え（NAT）もしません。それは NAT のレッスンで見ます。',
        )}
      </div>
      {/* What the trace records: 64 on every row up to and including R-1's
          FWD row, 63 from the SW-2 row on. The text used to say "64 when it
          reaches R-1, 63 once it leaves", and R-1's own row shows 64. */}
      <div data-testid="client-server-ttl" style={{ marginTop: 6 }}>
        {t(
          'A packet carries a TTL, a lifetime count. Each router it passes takes one off, so a lost packet cannot circle forever. Press a row in the timeline to read it: still 64 on the R-1 row (FWD R-1), and 63 from the next row, SW-2, onward.',
          'パケットには TTL（寿命の数）があり、ルータを通るたびに 1 減ります。迷ったパケットが回り続けないためです。タイムラインの行を押すと読めます。R-1 の行（FWD R-1）ではまだ 64、次の SW-2 の行から 63 です。',
        )}
      </div>
    </div>
  );
}

export default function ClientServerDemo() {
  const shared = decodeTopology(window.location.search);
  const { isNarrow, width } = useViewport();
  // Five devices in a row need a wide canvas: beside the panel and the route
  // table, a laptop-width canvas zoomed out past the point where the canvas
  // folds an area, and the lesson opened with Client and Server hidden. The
  // two-row arrangement fits there.
  const compact = isNarrow || width < COMPACT_BELOW;
  // A network that came in the link keeps the arrangement it was shared with.
  const [locale] = useState(readLearningLocale);
  const topology = useMemo(
    () => shared ?? namedAreas(compact ? NARROW_TOPOLOGY : INITIAL_TOPOLOGY, locale),
    // `shared` is decoded from the address once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [compact, locale],
  );

  return (
    <DemoShell
      title="Client–Server"
      desc="Send one packet from a client to a server on another network, and watch the router pass it on."
    >
      <NetlabProvider key={compact ? 'compact' : 'wide'} topology={topology}>
        <SimulationProvider>
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Toolbar */}
            <div
              style={{
                padding: '4px 12px',
                background: 'var(--netlab-bg-surface)',
                borderBottom: '1px solid var(--netlab-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flexShrink: 0,
                // The controls are wider than a phone; without this the ones
                // past the right edge could not be reached.
                ...(isNarrow ? { overflowX: 'auto' } : {}),
              }}
            >
              {/* SimulationControls owns Send Packet + Play/Pause/Step/Reset */}
              <SimulationControls />

              <div style={{ marginLeft: 'auto' }}>
                {/* The link carries the network as it is taught, not the phone arrangement. */}
                <CopyLinkButton topology={shared ?? INITIAL_TOPOLOGY} />
              </div>
            </div>

            {/* Main content */}
            <LessonSplit style={{ flex: 1, overflow: 'hidden' }}>
              {/* Canvas */}
              <LessonCanvas
                style={{ flex: 1, position: 'relative' }}
                // Two areas in two rows on a phone: taller than the usual canvas,
                // so the devices are drawn at a size their names can be read.
                narrowHeight={380}
                canvas={
                  <>
                    <NetlabCanvas />
                    {!isNarrow && <SimulationOverlayDock showRouteTable />}
                    {!isNarrow && <AreaLegend />}
                  </>
                }
              />

              {/* Timeline panel */}
              <LessonPanel
                defaultWidth={380}
                style={{
                  background: 'var(--netlab-bg-primary)',
                  borderLeft: '1px solid var(--netlab-bg-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <ClientServerBrief />
                {/* Over a phone-width canvas the route table and the legend
                    hid every device, so there they are read in the panel
                    instead. The legend places itself against the bottom of
                    its box, which is given the height of its two rows. */}
                {isNarrow && (
                  <div style={{ display: 'grid', gap: 12, padding: 12 }}>
                    <div style={{ position: 'relative', height: 96 }}>
                      <AreaLegend />
                    </div>
                    <RouteTablePanel />
                    <PacketViewerPanel />
                  </div>
                )}
                <PacketTimeline holdUnreached />
              </LessonPanel>
            </LessonSplit>
          </div>
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
