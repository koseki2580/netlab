/* @vitest-environment jsdom */

// REQ-701, REQ-702: a topology that type-checks but cannot work says what is wrong, in
// development, instead of only dropping packets.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../layers/l2-datalink';
import '../layers/l3-network';
import '../layers/l7-application';
import { NetlabError } from '../errors';
import type { NetworkTopologyInput } from '../types/topology';
import { NetlabApp } from './NetlabApp';
import { NetlabProvider } from './NetlabProvider';

/** Client — router — server, as in the README; each test breaks one thing. */
function quickStart(): NetworkTopologyInput {
  const iface = (id: string, ipAddress: string, n: number) => ({
    id,
    name: id,
    ipAddress,
    prefixLength: 24,
    macAddress: `00:00:00:01:00:0${n}`,
  });
  return {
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
          interfaces: [iface('eth0', '10.0.0.1', 0), iface('eth1', '203.0.113.1', 1)],
        },
      },
      {
        id: 'server-1',
        type: 'server',
        position: { x: 400, y: 0 },
        data: { label: 'Server', role: 'server', layerId: 'l7', ip: '203.0.113.10' },
      },
    ],
    edges: [
      { id: 'e1', source: 'client-1', target: 'router-1', targetHandle: 'eth0' },
      { id: 'e2', source: 'router-1', target: 'server-1', sourceHandle: 'eth1' },
    ],
  };
}

let container: HTMLDivElement;
let root: Root;
let warn: ReturnType<typeof vi.spyOn>;

const render = (node: ReactNode) => act(async () => root.render(node));
const warnings = (): string[] =>
  warn.mock.calls
    .filter((call: unknown[]) => call[0] === '[netlab]')
    .map((call: unknown[]) => call.slice(1).join(' '));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('NetlabProvider — topology mistakes (REQ-701)', () => {
  it.each<[string, (t: NetworkTopologyInput) => void, string[]]>([
    [
      'a link to a device that does not exist',
      (t) => (t.edges[0]!.target = 'router-9'),
      ['e1', 'router-9'],
    ],
    ['two devices with one id', (t) => (t.nodes[2]!.id = 'client-1'), ['client-1', 'unique']],
    [
      'a device type no layer draws',
      (t) => (t.nodes[1]!.type = 'Router'),
      ['R-1', '"Router"', 'router'],
    ],
    [
      'a role the simulation does not know, by its case',
      (t) => (t.nodes[1]!.data.role = 'Router'),
      ['R-1', '"Router"', '"router"'],
    ],
    [
      'a router without interfaces',
      (t) => delete t.nodes[1]!.data.interfaces,
      ['R-1', 'interfaces'],
    ],
    [
      'an address with a prefix length',
      (t) => (t.nodes[0]!.data.ip = '10.0.0.11/24'),
      ['Client', '10.0.0.11/24', '"10.0.0.11"'],
    ],
  ])('TC-3663: %s is named once in a warning', async (_, breakIt, words) => {
    const topology = quickStart();
    breakIt(topology);
    await render(<NetlabProvider topology={topology}>{null}</NetlabProvider>);
    await render(<NetlabProvider topology={{ ...topology }}>{null}</NetlabProvider>);

    const said = warnings().filter((text) => words.every((word) => text.includes(word)));
    expect(said).toHaveLength(1);
  });

  it('TC-3664: says nothing about a topology that is right, nor in production', async () => {
    await render(<NetlabProvider topology={quickStart()}>{null}</NetlabProvider>);
    expect(warnings()).toEqual([]);

    vi.stubEnv('NODE_ENV', 'production');
    const topology = quickStart();
    topology.edges[1]!.target = 'server-9';
    await render(<NetlabProvider topology={topology}>{null}</NetlabProvider>);
    expect(warnings()).toEqual([]);
  });
});

describe('NetlabApp without a topology (REQ-702)', () => {
  it.each([
    ['none yet, as while it loads', undefined],
    ['no edges', { nodes: [] }],
  ])('TC-3665: %s throws an error that says what to pass', async (_, topology) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let thrown: unknown;
    try {
      await render(<NetlabApp topology={topology as unknown as NetworkTopologyInput} />);
    } catch (error) {
      thrown = error;
    }
    expect(NetlabError.isInstance(thrown) && thrown.code).toBe('config/missing-topology');
    expect((thrown as Error).message).toMatch(/nodes.*edges/);
  });
});
