import { useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { useNetlabContext } from '../../src/components/NetlabContext';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { RouteTable, RouteTablePanel } from '../../src/components/controls/RouteTable';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import type { NetworkTopology } from '../../src/types/topology';
import type { NetworkArea } from '../../src/types/areas';
import { useViewport } from '../../src/utils/useViewport';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { LESSON_CARD, lessonChoice } from '../components/lessonStyles';
import { arrangeForPhone } from '../components/phoneLayout';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { PredictAndSend } from '../networking/PredictAndSend';
import {
  DMZ_OPTIONS,
  DMZ_PHONE_POSITIONS,
  DMZ_TRIPS,
  dmzAnswer,
  dmzPacket,
  dmzWhy,
} from './dmzLesson';

// ──────────────────────────────────────────────────────────────
// Classic DMZ topology:
//
//   [Private: 10.0.0.0/24]   →  FW-1  →  [DMZ: 172.16.1.0/24]  →  FW-2  →  [Public: 203.0.113.0/24]
//    Client + SW-1                          SW-DMZ + Web Server              SW-Pub + Internet
//
// The Web Server hangs below SW-DMZ: in one row, the link from SW-DMZ to FW-2
// was drawn through it, as if every packet to the Internet passed the server.
// ──────────────────────────────────────────────────────────────

const AREAS: NetworkArea[] = [
  {
    id: 'private',
    name: 'Private (10.0.0.0/24)',
    type: 'private',
    subnet: '10.0.0.0/24',
    devices: ['client-1', 'switch-1'],
    visualConfig: { x: 20, y: 120, width: 260, height: 180 },
  },
  {
    id: 'dmz',
    name: 'DMZ (172.16.1.0/24)',
    type: 'dmz',
    subnet: '172.16.1.0/24',
    devices: ['switch-dmz', 'web-server'],
    visualConfig: { x: 455, y: 120, width: 130, height: 320 },
  },
  {
    id: 'public',
    name: 'Public (203.0.113.0/24)',
    type: 'public',
    subnet: '203.0.113.0/24',
    devices: ['switch-pub', 'internet'],
    visualConfig: { x: 760, y: 120, width: 250, height: 180 },
  },
];

const TOPOLOGY: NetworkTopology = {
  nodes: [
    // ── Private zone ──
    {
      id: 'client-1',
      type: 'client',
      position: { x: 40, y: 180 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10', areaId: 'private' },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 180, y: 180 },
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

    // ── FW-1: Private → DMZ ──
    {
      id: 'fw-1',
      type: 'router',
      position: { x: 330, y: 180 },
      data: {
        label: 'FW-1',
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
            ipAddress: '172.16.1.1',
            prefixLength: 24,
            macAddress: '00:00:00:02:00:01',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '172.16.1.0/24', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: '172.16.1.2' },
          { destination: '0.0.0.0/0', nextHop: '172.16.1.2' },
        ],
      },
    },

    // ── DMZ zone ──
    {
      id: 'switch-dmz',
      type: 'switch',
      position: { x: 480, y: 180 },
      data: {
        label: 'SW-DMZ',
        role: 'switch',
        layerId: 'l2',
        areaId: 'dmz',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:03:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:03:00:01' },
        ],
      },
    },
    {
      id: 'web-server',
      type: 'server',
      position: { x: 480, y: 320 },
      data: {
        label: 'Web Server',
        role: 'server',
        layerId: 'l7',
        ip: '172.16.1.10',
        areaId: 'dmz',
      },
    },

    // ── FW-2: DMZ → Public ──
    {
      id: 'fw-2',
      type: 'router',
      position: { x: 630, y: 180 },
      data: {
        label: 'FW-2',
        role: 'router',
        layerId: 'l3',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '172.16.1.2',
            prefixLength: 24,
            macAddress: '00:00:00:04:00:00',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '203.0.113.1',
            prefixLength: 24,
            macAddress: '00:00:00:04:00:01',
          },
        ],
        staticRoutes: [
          { destination: '172.16.1.0/24', nextHop: 'direct' },
          { destination: '203.0.113.0/24', nextHop: 'direct' },
          { destination: '10.0.0.0/24', nextHop: '172.16.1.1' },
          { destination: '0.0.0.0/0', nextHop: '203.0.113.254' },
        ],
      },
    },

    // ── Public zone ──
    {
      id: 'switch-pub',
      type: 'switch',
      position: { x: 780, y: 180 },
      data: {
        label: 'SW-Pub',
        role: 'switch',
        layerId: 'l2',
        areaId: 'public',
        ports: [
          { id: 'p0', name: 'fa0/0', macAddress: '00:00:00:05:00:00' },
          { id: 'p1', name: 'fa0/1', macAddress: '00:00:00:05:00:01' },
        ],
      },
    },
    {
      id: 'internet',
      type: 'server',
      position: { x: 910, y: 180 },
      data: {
        label: 'Internet',
        role: 'server',
        layerId: 'l7',
        ip: '203.0.113.10',
        areaId: 'public',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'switch-1', type: 'smoothstep' },
    { id: 'e2', source: 'switch-1', target: 'fw-1', type: 'smoothstep' },
    { id: 'e3', source: 'fw-1', target: 'switch-dmz', type: 'smoothstep' },
    { id: 'e4', source: 'switch-dmz', target: 'web-server', type: 'smoothstep' },
    { id: 'e5', source: 'switch-dmz', target: 'fw-2', type: 'smoothstep' },
    { id: 'e6', source: 'fw-2', target: 'switch-pub', type: 'smoothstep' },
    { id: 'e7', source: 'switch-pub', target: 'internet', type: 'smoothstep' },
  ],
  areas: AREAS,
  routeTables: new Map(),
};

export const DMZ_DEMO_TOPOLOGY = TOPOLOGY;

const PHONE_TOPOLOGY = arrangeForPhone(TOPOLOGY, DMZ_PHONE_POSITIONS);

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  padding: 12,
  display: 'grid',
  gap: 12,
  alignContent: 'start',
};

/** Pick a trip between zones, predict the routers on it, send, and read why (REQ-691). */
function DmzTrips() {
  const t = useT();
  const { topology } = useNetlabContext();
  const { engine, sendPacket, state } = useSimulation();
  const [trip, setTrip] = useState(DMZ_TRIPS[0]!);
  const [sentId, setSentId] = useState<string | null>(null);
  const [seen, setSeen] = useState<readonly string[]>([]);
  const inFlight = useJourneyInFlight();
  const trace = state.traces.find((candidate) => candidate.packetId === sentId);
  const revealed = trace !== undefined && !inFlight;
  const sending = sentId !== null && !revealed;

  const send = async () => {
    const packet = dmzPacket(topology, trip);
    if (!packet) return;
    engine.reset();
    setSentId(packet.id);
    await sendPacket(packet);
    setSeen((now) => (now.includes(trip.id) ? now : [...now, trip.id]));
  };

  return (
    <>
      <div style={LESSON_CARD} data-testid="lesson-brief">
        <div data-testid="lesson-lead" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.6 }}>
          {t(
            'Three zones, three networks: what joins them?',
            '3 つの区画は 3 つのネットワーク。つないでいるのは何でしょう？',
          )}
        </div>
        <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.7 }}>
          {t(
            'Servers that outsiders use are kept in a zone of their own, the DMZ, between the private network and the public one. Choose a trip, predict the routers on it, and send.',
            '外の人が使うサーバは、社内（Private）と外（Public）のあいだの専用の区画「DMZ」に置きます。行き先を選び、途中で通るルータを予想してから送ってください。',
          )}
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label={t('Trip', '行き先')}
        style={{ display: 'grid', gap: 6 }}
        data-testid="dmz-trips"
      >
        {DMZ_TRIPS.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={trip.id === option.id}
            data-testid={`dmz-trip-${option.id}`}
            data-seen={String(seen.includes(option.id) && !(sending && trip.id === option.id))}
            disabled={sending}
            onClick={() => {
              setTrip(option);
              setSentId(null);
            }}
            style={{ ...lessonChoice(trip.id === option.id), textAlign: 'left' }}
          >
            {trip.id === option.id ? '✓ ' : ''}
            {t(option.label.en, option.label.ja)}
            {seen.includes(option.id) && !(sending && trip.id === option.id)
              ? t(' — sent', ' — 送信済み')
              : ''}
          </button>
        ))}
      </div>
      <PredictAndSend
        key={trip.id}
        prefix="dmz"
        questions={[
          {
            id: 'routers',
            question: {
              en: `${trip.label.en}: which routers does the packet cross?`,
              ja: `${trip.label.ja}：パケットはどのルータを通るでしょう？`,
            },
            options: DMZ_OPTIONS,
            answer: trace ? dmzAnswer(trace, topology) : undefined,
          },
        ]}
        sendLabel={{ en: 'Send a packet', ja: 'パケットを送る' }}
        onSend={() => void send()}
        onAgain={() => setSentId(null)}
        revealed={revealed}
        sending={sending}
        why={trace ? dmzWhy(trace, topology) : undefined}
      />
    </>
  );
}

export default function DmzDemo() {
  const { isNarrow } = useViewport();
  const topology = isNarrow ? PHONE_TOPOLOGY : TOPOLOGY;
  return (
    <DemoShell
      title="DMZ Segmentation"
      desc="Three zones joined by two routers: Private → DMZ → Public"
    >
      <NetlabProvider key={isNarrow ? 'narrow' : 'wide'} topology={topology}>
        <SimulationProvider>
          <LessonSplit pinned>
            {/*
              Three rows of zones on a phone: more of its height, and a thinner
              margin round the drawing, or the routers' names were under 7.5px
              and every zone was folded into one box.
            */}
            <LessonCanvas
              pinnedShare={0.56}
              canvas={<NetlabCanvas {...(isNarrow ? { fitViewPadding: 0.04 } : {})} />}
            >
              {/* Over the diagram on a wide screen; on a phone it hid the devices. */}
              {!isNarrow && <RouteTable />}
            </LessonCanvas>
            <LessonPanel defaultWidth={380} maxWidth={640} style={PANEL_STYLE}>
              <DmzTrips />
              {isNarrow && <RouteTablePanel />}
            </LessonPanel>
          </LessonSplit>
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
