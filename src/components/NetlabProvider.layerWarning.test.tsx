/* @vitest-environment jsdom */

// REQ-575: a topology whose devices have no registered layer warns once, in
// development, with the import that fixes it. Each test loads the provider and
// the layer registry afresh, so which layers are registered is the test's own.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NetworkTopology } from '../types/topology';

const topology: NetworkTopology = {
  nodes: [
    {
      id: 'client-1',
      type: 'client',
      position: { x: 0, y: 0 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
    {
      id: 'router-1',
      type: 'router',
      position: { x: 200, y: 0 },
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
        ],
      },
    },
  ],
  edges: [{ id: 'e1', source: 'client-1', target: 'router-1', targetHandle: 'eth0' }],
  areas: [],
  routeTables: new Map(),
};

let container: HTMLDivElement;
let roots: Root[];
let warn: ReturnType<typeof vi.spyOn>;

async function loadProvider(layers: readonly string[]) {
  vi.resetModules();
  for (const layer of layers) await import(`../layers/${layer}/index.ts`);
  return (await import('./NetlabProvider')).NetlabProvider;
}

async function mount(node: ReactNode) {
  const root = createRoot(container.appendChild(document.createElement('div')));
  roots.push(root);
  await act(async () => root.render(node));
  return root;
}

function netlabWarnings(): string[] {
  return warn.mock.calls
    .filter((call: unknown[]) => call[0] === '[netlab]')
    .map((call: unknown[]) => call.slice(1).join(' '));
}

function layerWarnings(): string[] {
  return netlabWarnings().filter((text) => text.includes('@koseki2580/netlab/layers/'));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  roots = [];
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  for (const root of roots) act(() => root.unmount());
  container.remove();
  warn.mockRestore();
  vi.unstubAllEnvs();
});

describe('NetlabProvider — missing layer warning (REQ-575)', () => {
  it('TC-3380: names the router and the import of the layer it lacks', async () => {
    const NetlabProvider = await loadProvider(['l7-application']);
    await mount(<NetlabProvider topology={topology}>{null}</NetlabProvider>);

    const warnings = layerWarnings();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('R-1');
    expect(warnings[0]).toContain("import '@koseki2580/netlab/layers/l3-network';");
    expect(warnings[0]).not.toContain('l7-application');
  });

  it('TC-3381: says it once, across re-renders and a second provider', async () => {
    const NetlabProvider = await loadProvider(['l7-application']);
    const root = await mount(<NetlabProvider topology={topology}>{null}</NetlabProvider>);
    await act(async () =>
      root.render(<NetlabProvider topology={{ ...topology }}>{null}</NetlabProvider>),
    );
    await mount(<NetlabProvider topology={topology}>{null}</NetlabProvider>);

    expect(layerWarnings()).toHaveLength(1);
  });

  it('TC-3382: says nothing when every layer is registered, or in production', async () => {
    const Registered = await loadProvider(['l3-network', 'l7-application']);
    await mount(<Registered topology={topology}>{null}</Registered>);
    expect(layerWarnings()).toHaveLength(0);

    vi.stubEnv('NODE_ENV', 'production');
    const InProduction = await loadProvider([]);
    await mount(<InProduction topology={topology}>{null}</InProduction>);
    expect(layerWarnings()).toHaveLength(0);
  });
});
