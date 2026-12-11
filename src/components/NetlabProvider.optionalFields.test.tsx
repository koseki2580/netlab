/* @vitest-environment jsdom */

// REQ-580: a topology read from JSON has no `areas` and no `routeTables` Map.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../layers/l3-network';
import '../layers/l7-application';
import type { NetworkTopologyInput } from '../types/topology';
import { NetlabApp } from './NetlabApp';
import { useNetlabContext } from './NetlabContext';
import { NetlabProvider } from './NetlabProvider';

vi.mock('./engine/SimulatorMaxGraph', () => ({ SimulatorMaxGraph: () => null }));

// As an app reading JSON would write it: no `areas`, no `routeTables`. The
// annotation is part of the test: it type-checks only when both may be left out.
const topology: NetworkTopologyInput = structuredClone({
  nodes: [
    {
      id: 'router-1',
      type: 'router',
      position: { x: 0, y: 0 },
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
    {
      id: 'client-1',
      type: 'client',
      position: { x: 200, y: 0 },
      data: { label: 'Client', role: 'client', layerId: 'l7', ip: '10.0.0.10' },
    },
  ],
  edges: [{ id: 'e1', source: 'client-1', target: 'router-1', targetHandle: 'eth0' }],
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a topology with no areas and no route tables (REQ-580)', () => {
  it('TC-3390: the provider computes the routes and NetlabApp renders', async () => {
    let routes: string[] = [];
    function Probe() {
      routes = (useNetlabContext().routeTable.get('router-1') ?? []).map((r) => r.destination);
      return null;
    }
    await act(async () =>
      root.render(
        <NetlabProvider topology={topology}>
          <Probe />
        </NetlabProvider>,
      ),
    );
    expect(routes).toContain('10.0.0.0/24');

    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => root.render(<NetlabApp topology={topology} simulation />));
    expect(container.querySelector('[data-testid="netlab-canvas"]')).not.toBeNull();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
