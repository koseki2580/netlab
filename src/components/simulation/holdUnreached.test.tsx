/* @vitest-environment jsdom */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HookEngine } from '../../hooks/HookEngine';
import { SimulationContext, type SimulationContextValue } from '../../simulation/SimulationContext';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import type { PacketHop, PacketTrace, SimulationState } from '../../types/simulation';
import type { NetworkTopology } from '../../types/topology';
import { NetlabContext } from '../NetlabContext';
import { HopInspector } from './HopInspector';
import { PacketTimeline } from './PacketTimeline';
import { TraceSummary } from './TraceSummary';
import { travelledEdgeIds, travelledStepLimit } from './usePacketReach';

/**
 * The panels keep pace with the packet (REQ-747, REQ-748, REQ-750): with
 * `holdUnreached` they show only what the travelling packet has got to.
 */

const node = (id: string, label: string, role: string, ip: string) => ({
  id,
  type: role,
  position: { x: 0, y: 0 },
  data: { label, role, layerId: 'l3' as const, ip },
});

const TOPOLOGY: NetworkTopology = {
  nodes: [
    node('client', 'Client', 'client', '10.0.0.10'),
    node('r1', 'R-1', 'router', '10.0.0.1'),
    node('r2', 'R-2', 'router', '172.16.0.2'),
    node('server', 'Server', 'server', '203.0.113.10'),
  ],
  edges: [
    { id: 'e1', source: 'client', target: 'r1' },
    { id: 'e2', source: 'r1', target: 'r2' },
    { id: 'e3', source: 'r2', target: 'server' },
  ],
  areas: [],
  routeTables: new Map(),
};

function hop(step: number, nodeId: string, extra: Partial<PacketHop> = {}): PacketHop {
  return {
    step,
    nodeId,
    nodeLabel: TOPOLOGY.nodes.find((candidate) => candidate.id === nodeId)?.data.label ?? nodeId,
    srcIp: '10.0.0.10',
    dstIp: '203.0.113.10',
    ttl: 64,
    protocol: 'ICMP',
    event: 'forward',
    timestamp: step,
    ...extra,
  };
}

const NAT_HOP = hop(1, 'r1', {
  fromNodeId: 'client',
  toNodeId: 'r2',
  activeEdgeId: 'e2',
  dstIp: '198.51.100.7',
  natTranslation: {
    type: 'snat',
    preSrcIp: '10.0.0.10',
    preSrcPort: 40000,
    postSrcIp: '172.16.0.1',
    postSrcPort: 1024,
    preDstIp: '203.0.113.10',
    preDstPort: 80,
    postDstIp: '203.0.113.10',
    postDstPort: 80,
  },
});

const TRACE: PacketTrace = {
  packetId: 'pkt-1',
  srcNodeId: 'client',
  dstNodeId: 'server',
  status: 'delivered',
  hops: [
    hop(0, 'client', { event: 'create', toNodeId: 'r1', activeEdgeId: 'e1' }),
    NAT_HOP,
    hop(2, 'r2', { fromNodeId: 'r1', toNodeId: 'server', activeEdgeId: 'e3' }),
    hop(3, 'server', { event: 'deliver', fromNodeId: 'r2' }),
  ],
};

function makeState(overrides: Partial<SimulationState> = {}): SimulationState {
  return {
    status: 'paused',
    traces: [TRACE],
    currentTraceId: TRACE.packetId,
    currentStep: -1,
    activeEdgeIds: [],
    activePathEdgeIds: ['e1', 'e2', 'e3'],
    highlightMode: 'path',
    traceColors: {},
    selectedHop: null,
    selectedPacket: null,
    nodeArpTables: {},
    natTables: [],
    connTrackTables: [],
    ...overrides,
  };
}

function contextValue(state: SimulationState): SimulationContextValue {
  return {
    engine: new SimulationEngine(TOPOLOGY, new HookEngine()),
    state,
    sendPacket: async () => {},
    simulateDhcp: async () => false,
    simulateDns: async () => null,
    getDhcpLeaseState: () => null,
    getDnsCache: () => null,
    exportPcap: () => new Uint8Array(),
    animationSpeed: 500,
    setAnimationSpeed: () => {},
    isRecomputing: false,
  };
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let canvas: HTMLDivElement | null = null;
let marker: HTMLDivElement | null = null;
const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

/** The diagram's packet marker, travelling and having got to `step`. */
function travelling(step: number | null) {
  canvas = document.createElement('div');
  canvas.setAttribute('data-testid', 'netlab-canvas');
  marker = document.createElement('div');
  marker.setAttribute('data-testid', 'canvas-packet');
  marker.setAttribute('data-moving', 'true');
  if (step !== null) marker.setAttribute('data-reached-step', String(step));
  canvas.appendChild(marker);
  document.body.appendChild(canvas);
}

async function rests() {
  await act(async () => {
    marker?.setAttribute('data-moving', 'false');
    marker?.removeAttribute('data-reached-step');
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function render(state: SimulationState, children: ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <NetlabContext.Provider
        value={{
          topology: TOPOLOGY,
          routeTable: TOPOLOGY.routeTables,
          areas: TOPOLOGY.areas,
          hookEngine: new HookEngine(),
        }}
      >
        <SimulationContext.Provider value={contextValue(state)}>
          {children}
        </SimulationContext.Provider>
      </NetlabContext.Provider>,
    );
  });
}

const rows = () =>
  Array.from(container?.querySelectorAll('[data-testid="trace-hop"]') ?? []).map((row) =>
    row.getAttribute('data-event'),
  );
const summary = () => container?.querySelector('[data-testid="trace-summary"]')?.textContent ?? '';
const timelineText = () =>
  container?.querySelector('[data-testid="demo-trace-log"]')?.textContent ?? '';

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  canvas?.remove();
  root = null;
  container = null;
  canvas = null;
  marker = null;
});

describe('holdUnreached', () => {
  it('TC-3771: the timeline lists only the hops the travelling packet has got to, then all of them', async () => {
    travelling(1);
    render(makeState(), <PacketTimeline holdUnreached />);

    expect(rows()).toEqual(['create', 'forward']);
    expect(timelineText()).not.toContain('4 steps in this trace');

    await rests();
    expect(rows()).toEqual(['create', 'forward', 'forward', 'deliver']);
    expect(timelineText()).toContain('4 steps in this trace');
  });

  it('TC-3772: without the prop the timeline and summary show the whole trace while it travels', () => {
    travelling(1);
    render(
      makeState(),
      <>
        <TraceSummary />
        <PacketTimeline />
      </>,
    );

    expect(rows()).toEqual(['create', 'forward', 'forward', 'deliver']);
    expect(summary()).toMatch(/Steps:\s*4/);
    expect(summary()).toContain('delivered');
  });

  it('TC-3773: the summary counts the hops reached and says in-progress until the packet rests', async () => {
    travelling(1);
    render(makeState(), <TraceSummary holdUnreached />);

    expect(summary()).toMatch(/Steps:\s*2/);
    expect(summary()).toContain('in-progress');
    expect(summary()).not.toContain('delivered');
    // The destination as the furthest hop reached carried it.
    expect(summary()).toContain('198.51.100.7');

    await rests();
    expect(summary()).toMatch(/Steps:\s*4/);
    expect(summary()).toContain('delivered');
    expect(summary()).toContain('203.0.113.10');
  });

  it('TC-3774: the hop details say the packet is on its way until it arrives at the chosen hop', async () => {
    travelling(null);
    render(makeState({ selectedHop: NAT_HOP, currentStep: 1 }), <HopInspector holdUnreached />);
    const text = () => container?.textContent ?? '';

    expect(text()).toContain('on its way to R-1');
    expect(text()).not.toContain('NAT TRANSLATION');

    await rests();
    expect(text()).toContain('NAT TRANSLATION');
    expect(text()).not.toContain('on its way');
  });
});

describe('the travelled part of the path (REQ-750)', () => {
  it('TC-3775: lights the links of the hops reached, and the whole path once rested or as before', () => {
    // A journey that has got to step 1 (R-1): the links of hops 0 and 1.
    expect(travelledEdgeIds(TRACE, 1)).toEqual(['e1', 'e2']);
    expect(travelledEdgeIds(TRACE, 0)).toEqual(['e1']);
    // Nothing reached yet: nothing lit.
    expect(travelledEdgeIds(TRACE, -1)).toEqual([]);
    // A rested journey: every link.
    expect(travelledEdgeIds(TRACE, Number.POSITIVE_INFINITY)).toEqual(['e1', 'e2', 'e3']);
  });

  it('TC-3775: goes as far as the travelling packet, the stepped or chosen hop, or the whole rested journey', () => {
    const journey = { currentStep: -1, selectedHop: null };
    expect(travelledStepLimit(journey, 1)).toBe(1);
    expect(travelledStepLimit(journey, null)).toBe(Number.POSITIVE_INFINITY);
    expect(travelledStepLimit({ currentStep: 2, selectedHop: null }, null)).toBe(2);
    expect(travelledStepLimit({ currentStep: -1, selectedHop: NAT_HOP }, null)).toBe(1);
  });
});
