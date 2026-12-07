/* @vitest-environment jsdom */

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NetlabProvider } from '../components/NetlabProvider';
import type { NetworkTopology } from '../types/topology';
import { useNetlabHooks } from './useNetlabHooks';

const actEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};

const topology: NetworkTopology = {
  nodes: [
    {
      id: 'n1',
      type: 'router',
      position: { x: 0, y: 0 },
      data: { label: 'R1', role: 'router', layerId: 'l3' },
    },
  ],
  edges: [],
  areas: [],
  routeTables: new Map(),
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let seen: ReturnType<typeof useNetlabHooks>[] = [];
let rerender: () => void = () => undefined;

function Probe() {
  const [, setTick] = useState(0);
  rerender = () => setTick((tick) => tick + 1);
  seen.push(useNetlabHooks());
  return null;
}

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  seen = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <NetlabProvider topology={topology}>
        <Probe />
      </NetlabProvider>,
    );
  });
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
});

describe('useNetlabHooks', () => {
  it('keeps the same on and emit across re-renders, so an effect keyed on them subscribes once', () => {
    act(() => rerender());
    act(() => rerender());
    const [first, ...rest] = seen;
    expect(rest.length).toBeGreaterThan(0);
    for (const later of rest) {
      expect(later.on).toBe(first!.on);
      expect(later.emit).toBe(first!.emit);
    }
  });

  it('delivers an event emitted on the provider to a handler registered with on', async () => {
    const { on, emit } = seen[0]!;
    const forwarded: string[] = [];
    const unsubscribe = on('packet:forward', async (ctx, next) => {
      forwarded.push(`${ctx.fromNodeId}->${ctx.toNodeId}`);
      await next();
    });
    const context = {
      fromNodeId: 'n1',
      toNodeId: 'n2',
    } as Parameters<typeof emit<'packet:forward'>>[1];
    await emit('packet:forward', context);
    unsubscribe();
    await emit('packet:forward', context);
    expect(forwarded).toEqual(['n1->n2']);
  });
});
