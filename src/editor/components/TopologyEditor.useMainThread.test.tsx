/* @vitest-environment jsdom */
/**
 * TC-3316 (REQ-543): the components that create their own SimulationProvider let the host run the
 * simulation on the main thread. Whether a worker is started is the contract here, so the test
 * counts the workers the page starts.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetlabApp } from '../../components/NetlabApp';
import type { NetworkTopology } from '../../types/topology';
import type { GraphEngineProps } from '../engine/types';
import { TopologyEditor } from './TopologyEditor';

vi.mock('../../components/NetlabCanvas', () => ({ NetlabCanvas: () => null }));
vi.mock('../../components/simulation/SimulationControls', () => ({
  SimulationControls: () => null,
}));
vi.mock('../../components/simulation/PacketTimeline', () => ({ PacketTimeline: () => null }));
vi.mock('../../components/simulation/SimulationOverlayDock', () => ({
  SimulationOverlayDock: () => null,
}));

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let container: HTMLDivElement | null = null;
let root: Root | null = null;
let workersStarted = 0;

class CountingWorker {
  onmessage: unknown = null;
  onerror: unknown = null;
  onmessageerror: unknown = null;
  constructor() {
    workersStarted += 1;
  }
  postMessage(): void {}
  terminate(): void {}
  addEventListener(): void {}
}

function NoCanvas(_props: GraphEngineProps) {
  return null;
}

const topology: NetworkTopology = {
  nodes: [
    {
      id: 'r1',
      type: 'router',
      position: { x: 0, y: 0 },
      data: { label: 'R1', role: 'router', layerId: 'l3' },
    },
  ],
  edges: [],
  areas: [],
  routeTables: new Map(),
};

async function mount(ui: React.ReactElement): Promise<number> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(ui);
  });
  // The worker's code is loaded on first use, so it starts a moment later.
  await act(async () => {
    await new Promise((done) => setTimeout(done, 50));
  });
  return workersStarted;
}

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  workersStarted = 0;
  vi.stubGlobal('Worker', CountingWorker);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
});

describe('useMainThread on components that create their own SimulationProvider (TC-3316)', () => {
  it('TopologyEditor starts no worker with it', async () => {
    expect(await mount(<TopologyEditor engine={NoCanvas} useMainThread />)).toBe(0);
  });

  it('TopologyEditor starts a worker without it', async () => {
    expect(await mount(<TopologyEditor engine={NoCanvas} />)).toBeGreaterThan(0);
  });

  it('NetlabApp starts no worker with it', async () => {
    expect(await mount(<NetlabApp topology={topology} simulation useMainThread />)).toBe(0);
  });

  it('NetlabApp starts a worker without it', async () => {
    expect(await mount(<NetlabApp topology={topology} simulation />)).toBeGreaterThan(0);
  });
});
