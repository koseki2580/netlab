/* @vitest-environment jsdom */

import { act, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SimulationContextValue } from '../../../simulation/SimulationContext';
import type { PacketHop, PacketTrace, SimulationState } from '../../../types/simulation';
import type { NetlabNode, NetworkTopology } from '../../../types/topology';
import { ArpServicesTab } from './ArpServicesTab';
import { NodeTabs } from './NodeTabs';
import type { NodeTabProps } from './registry';

/**
 * A device's panel keeps what the device learned back until the travelling
 * packet has got there (REQ-781).
 */

const device = (id: string, role: string): NetlabNode => ({
  id,
  type: role,
  position: { x: 0, y: 0 },
  data: { label: id.toUpperCase(), role, layerId: role === 'switch' ? 'l2' : 'l7' },
});

const NODES = [device('h1', 'client'), device('sw', 'switch'), device('h2', 'client')];
const TOPOLOGY: NetworkTopology = {
  nodes: NODES,
  edges: [
    { id: 'e1', source: 'h1', target: 'sw' },
    { id: 'e2', source: 'sw', target: 'h2' },
  ],
  areas: [],
  routeTables: new Map(),
};

function hop(step: number, nodeId: string, event: PacketHop['event']): PacketHop {
  return {
    step,
    nodeId,
    nodeLabel: nodeId,
    srcIp: '10.0.0.1',
    dstIp: '10.0.0.2',
    ttl: 64,
    protocol: 'ICMP',
    event,
    timestamp: step,
  };
}

/** To H2 and back: H1 at steps 0 and 5, SW1 at steps 1 and 4. */
const TRACE: PacketTrace = {
  packetId: 'pkt-1',
  srcNodeId: 'h1',
  dstNodeId: 'h2',
  status: 'delivered',
  hops: [
    hop(0, 'h1', 'create'),
    hop(1, 'sw', 'forward'),
    hop(2, 'h2', 'deliver'),
    hop(3, 'h2', 'create'),
    hop(4, 'sw', 'forward'),
    hop(5, 'h1', 'deliver'),
  ],
};

const STATE: SimulationState = {
  status: 'paused',
  traces: [TRACE],
  currentTraceId: TRACE.packetId,
  currentStep: -1,
  activeEdgeIds: [],
  activePathEdgeIds: [],
  highlightMode: 'path',
  traceColors: {},
  selectedHop: null,
  selectedPacket: null,
  nodeArpTables: {},
  natTables: [],
  connTrackTables: [],
};

/** What the engine has already learned: SW1's snooping entry, H1's joined group. */
const SIM = {
  state: STATE,
  getDhcpLeaseState: () => null,
  getDnsCache: () => null,
  engine: {
    getRuntimeNodeIp: () => undefined,
    getUdpBindings: () => null,
    getMulticastTableSnapshot: () => [
      { vlanId: 10, multicastMac: '01:00:5e:01:01:01', ports: ['fa0/2'] },
    ],
    getIgmpMembershipSnapshot: () => [],
    getJoinedGroups: () => ['239.1.1.1'],
  },
} as unknown as SimulationContextValue;

/** A tab that shows the groups it was given, as a host's overview does. */
function GroupsTab({ joinedGroups }: NodeTabProps) {
  return <div>groups: {joinedGroups.join(',')}</div>;
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let canvas: HTMLDivElement | null = null;
let marker: HTMLDivElement | null = null;
const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

/** The diagram's packet marker, travelling and having got to `step`. */
function travelling(step: number) {
  canvas = document.createElement('div');
  canvas.setAttribute('data-testid', 'netlab-canvas');
  marker = document.createElement('div');
  marker.setAttribute('data-testid', 'canvas-packet');
  marker.setAttribute('data-moving', 'true');
  marker.setAttribute('data-reached-step', String(step));
  canvas.appendChild(marker);
  document.body.appendChild(canvas);
}

async function reaches(step: number) {
  await act(async () => {
    marker?.setAttribute('data-reached-step', String(step));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function rests() {
  await act(async () => {
    marker?.setAttribute('data-moving', 'false');
    marker?.removeAttribute('data-reached-step');
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function render(nodeId: string, Tab: ComponentType<NodeTabProps>, holdUnreached?: boolean) {
  const node = NODES.find((candidate) => candidate.id === nodeId) ?? device(nodeId, 'switch');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <NodeTabs
        Tab={Tab}
        node={node}
        nodeId={nodeId}
        canEdit={false}
        topology={TOPOLOGY}
        updateSnapshot={() => {}}
        simCtx={SIM}
        {...(holdUnreached !== undefined ? { holdUnreached } : {})}
      />,
    );
  });
}

const text = () => container?.textContent ?? '';
const held = () => container?.querySelector('[data-testid="node-panel-held"]') !== null;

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

describe('NodeTabs holdUnreached (REQ-781)', () => {
  it("TC-3840: holds the switch's table until the packet makes its last visit there, then shows it", async () => {
    travelling(3);
    render('sw', ArpServicesTab, true);
    expect(held()).toBe(true);
    expect(text()).toContain('SW');
    expect(text()).not.toContain('01:00:5e:01:01:01');

    await reaches(4);
    expect(held()).toBe(false);
    expect(text()).toContain('01:00:5e:01:01:01');

    await rests();
    expect(text()).toContain('01:00:5e:01:01:01');
  });

  it('TC-3841: without the prop, or for a device the trace does not visit, shows the table', async () => {
    travelling(3);
    render('sw', ArpServicesTab);
    expect(held()).toBe(false);
    expect(text()).toContain('01:00:5e:01:01:01');
    act(() => root?.unmount());
    container?.remove();

    render('sw9', ArpServicesTab, true);
    expect(held()).toBe(false);
    expect(text()).toContain('01:00:5e:01:01:01');
  });

  it('TC-3842: holds a host the packet left and comes back to until it is back', async () => {
    travelling(2);
    render('h1', GroupsTab, true);
    expect(held()).toBe(true);
    expect(text()).not.toContain('239.1.1.1');

    await reaches(5);
    expect(held()).toBe(false);
    expect(text()).toContain('239.1.1.1');
  });
});
