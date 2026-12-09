/* @vitest-environment jsdom */

import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useNetlabContext } from '../../components/NetlabContext';
import type { NetworkArea } from '../../types/areas';
import type { NetlabNode } from '../../types/topology';
import type { GraphEngineProps } from '../engine/types';
import type { EditorTopology } from '../types';
import { createRouterNode, createSwitchNode } from '../utils/nodeFactory';
import { TopologyEditor } from './TopologyEditor';

const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let engineProps: GraphEngineProps | null = null;
let providerAreas: readonly NetworkArea[] = [];

/** A stand-in canvas: records what the editor hands it and what its provider holds. */
function ProbeEngine(props: GraphEngineProps) {
  engineProps = props;
  providerAreas = useNetlabContext().topology.areas;
  return null;
}

function node(id: string, layerId: 'l2' | 'l3', x = 0): NetlabNode {
  const built = layerId === 'l2' ? createSwitchNode({ x, y: 0 }) : createRouterNode({ x, y: 0 });
  return { ...built, id, data: { ...built.data, label: id } };
}

const AREA: NetworkArea = {
  id: 'lan',
  name: 'LAN',
  type: 'private',
  subnet: '10.0.0.0/24',
  devices: ['sw1'],
  visualConfig: { x: 0, y: 0, width: 300, height: 200 },
};

function render(initialTopology: EditorTopology, onTopologyChange: (t: EditorTopology) => void) {
  act(() => {
    root?.render(
      <StrictMode>
        <TopologyEditor
          engine={ProbeEngine}
          initialTopology={initialTopology}
          onTopologyChange={onTopologyChange}
        />
      </StrictMode>,
    );
  });
}

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  engineProps = null;
  providerAreas = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
});

describe('TopologyEditor', () => {
  it('TC-3325: keeps the areas of the initial topology', () => {
    const reported: EditorTopology[] = [];
    render({ nodes: [node('sw1', 'l2'), node('r1', 'l3', 200)], edges: [], areas: [AREA] }, (t) =>
      reported.push(t),
    );

    expect(providerAreas).toEqual([AREA]);

    act(() => engineProps?.onConnect({ source: 'sw1', target: 'r1' }));

    expect(providerAreas).toEqual([AREA]);
    expect(reported[reported.length - 1]?.areas).toEqual([AREA]);
  });

  it('TC-3326: does not report the topology on mount, nor when only the callback changes', () => {
    const reported: EditorTopology[] = [];
    const initial: EditorTopology = {
      nodes: [node('sw1', 'l2'), node('r1', 'l3', 200)],
      edges: [],
    };

    render(initial, (t) => reported.push(t));
    render(initial, (t) => reported.push(t));

    expect(reported).toEqual([]);
  });

  it('TC-3327: reports each change once', () => {
    const reported: EditorTopology[] = [];
    render({ nodes: [node('sw1', 'l2'), node('r1', 'l3', 200)], edges: [] }, (t) =>
      reported.push(t),
    );

    act(() => engineProps?.onConnect({ source: 'sw1', target: 'r1' }));

    expect(reported).toHaveLength(1);
    expect(reported[0]?.edges).toEqual([expect.objectContaining({ source: 'sw1', target: 'r1' })]);
  });
});
