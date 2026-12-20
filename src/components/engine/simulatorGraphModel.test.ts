/* @vitest-environment jsdom */

import { Graph } from '@maxgraph/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NetlabEdge, NetlabNode } from '../../types/topology';
import {
  DEFAULT_NODE_H,
  DEFAULT_NODE_W,
  edgeStyle,
  edgeVerdictGlyph,
  decorateEdges,
  edgeVerdictMessages,
  syncSimulatorCells,
} from './simulatorGraphModel';

function node(id: string, x = 0): NetlabNode {
  return {
    id,
    type: 'router',
    position: { x, y: 0 },
    data: { label: id, layerId: 'l3', role: 'router' },
  } as NetlabNode;
}

function edge(id: string, source: string, target: string, extra: Partial<NetlabEdge> = {}) {
  return { id, source, target, ...extra } as NetlabEdge;
}

let graph: Graph;
let parent: ReturnType<Graph['getDefaultParent']>;

const elements = new Map<string, HTMLElement>();

function drawnHost(target: NetlabNode) {
  let element = elements.get(target.id);
  if (!element) {
    element = document.createElement('div');
    element.setAttribute('data-testid', 'topology-node');
    element.textContent = target.data.label;
    elements.set(target.id, element);
  }
  return { element, width: DEFAULT_NODE_W, height: DEFAULT_NODE_H };
}

beforeEach(() => {
  elements.clear();
  const host = document.createElement('div');
  document.body.appendChild(host);
  graph = new Graph(host);
  graph.setHtmlLabels(true);
  parent = graph.getDefaultParent();
});

describe('drawing the simulator topology with maxGraph', () => {
  // TC-018
  it('draws every device, carrying the element its React component renders into', () => {
    const nodes = [node('r1'), node('r2', 200), node('r3', 400)];
    const cells = syncSimulatorCells(graph, parent, nodes, [], drawnHost);

    expect([...cells.keys()].sort()).toEqual(['r1', 'r2', 'r3']);
    for (const target of nodes) {
      const cell = cells.get(target.id)!;
      expect(cell.value).toBe(elements.get(target.id));
      expect(cell.geometry?.x).toBe(target.position.x);
    }
  });

  // TC-3140
  it('keeps an area background fixed on a canvas whose devices can be dragged', () => {
    const area = {
      id: 'area-private',
      type: 'netlab-area',
      position: { x: 0, y: 0 },
      draggable: false,
      data: { label: 'Private' },
    } as unknown as NetlabNode;
    const cells = syncSimulatorCells(graph, parent, [area, node('r1', 40)], [], drawnHost);
    graph.setCellsMovable(true);

    expect(graph.isCellMovable(cells.get('r1')!)).toBe(true);
    expect(graph.isCellMovable(cells.get('area-private')!)).toBe(false);
  });

  // TC-019
  it('skips a link to a device that is not drawn rather than failing the canvas', () => {
    const nodes = [node('r1'), node('r2', 200)];
    const edges = [edge('e1', 'r1', 'r2'), edge('gone', 'r1', 'collapsed-area')];

    syncSimulatorCells(graph, parent, nodes, edges, drawnHost);

    const model = graph.getDataModel();
    const drawnEdge = model.getCell('e1');
    expect(drawnEdge?.isEdge()).toBe(true);
    expect(drawnEdge?.source?.id).toBe('r1');
    expect(drawnEdge?.target?.id).toBe('r2');
    expect(model.getCell('gone')).toBeUndefined();
    // The devices are still drawn — the bad link did not take them with it.
    expect(model.getCell('r1')?.isVertex()).toBe(true);
    expect(model.getCell('r2')?.isVertex()).toBe(true);
  });

  // TC-020
  it('paints a link with the colour, weight and dashes the canvas computed', () => {
    const down = edge('e1', 'r1', 'r2', {
      style: { stroke: 'var(--netlab-accent-red)', strokeWidth: 2, strokeDasharray: '6 3' },
    });
    const style = edgeStyle(down);

    expect(style.strokeColor).toBe('var(--netlab-accent-red)');
    expect(style.strokeWidth).toBe(2);
    expect(style.dashed).toBe(true);
    expect(style.dashPattern).toBe('6 3');
  });

  // TC-020
  it('leaves a plain link undashed', () => {
    const style = edgeStyle(edge('e1', 'r1', 'r2'));
    expect(style.dashed).toBeUndefined();
    expect(style.strokeWidth).toBe(1);
  });

  // TC-023 — a wrong cable is marked on the link itself.
  it('marks a link the canvas found errors on, and says what they are', () => {
    const bad = edge('e1', 'r1', 'r2', {
      data: {
        validationResult: {
          errors: [{ message: 'Router to router needs a crossover cable' }],
          warnings: [],
        },
      },
    });

    expect(edgeVerdictGlyph(bad)).toBe('\u274c');
    expect(edgeVerdictMessages(bad)).toContain('crossover');

    const drawn = syncSimulatorCells(
      graph,
      parent,
      [node('r1'), node('r2', 200)],
      [bad],
      drawnHost,
    );
    expect(drawn.size).toBe(2);
    expect(graph.getDataModel().getCell('e1')?.value).toBe('\u274c');
  });

  // TC-023
  it('marks a link with only warnings differently, and a clean link not at all', () => {
    const warned = edge('e1', 'r1', 'r2', {
      data: { validationResult: { errors: [], warnings: [{ message: 'Speed mismatch' }] } },
    });
    expect(edgeVerdictGlyph(warned)).toBe('\u26a0\ufe0f');
    expect(edgeVerdictGlyph(edge('e2', 'r1', 'r2'))).toBe('');
  });

  // TC-018 — redrawing must not leave the previous topology behind.
  it('replaces the previous drawing rather than adding to it', () => {
    syncSimulatorCells(
      graph,
      parent,
      [node('r1'), node('r2', 200)],
      [edge('e1', 'r1', 'r2')],
      drawnHost,
    );
    const cells = syncSimulatorCells(graph, parent, [node('r1')], [], drawnHost);

    expect([...cells.keys()]).toEqual(['r1']);
    const model = graph.getDataModel();
    expect(model.getCell('r2')).toBeUndefined();
    expect(model.getCell('e1')).toBeUndefined();
  });

  // Link states: a failed link and a link spanning tree keeps out of forwarding
  // must each read differently from a healthy one, and not by colour alone.
  it('marks a failed link with a cross at its middle and names its state on the drawn link', () => {
    const edges = [
      edge('down', 'r1', 'r2', { data: { state: 'down' } }),
      edge('blocked', 'r2', 'r3', { data: { state: 'blocked' } }),
      edge('up', 'r1', 'r3'),
    ];
    syncSimulatorCells(
      graph,
      parent,
      [node('r1'), node('r2', 200), node('r3', 400)],
      edges,
      drawnHost,
    );
    decorateEdges(graph, edges);

    const model = graph.getDataModel();
    expect(model.getCell('down')?.value).toBe('\u2715');
    expect(model.getCell('blocked')?.value).toBe('\u2298');
    expect(model.getCell('up')?.value).toBe('');

    const drawnState = (id: string) =>
      graph.getView().getState(model.getCell(id)!)?.shape?.node?.getAttribute('data-edge-state');
    expect(drawnState('down')).toBe('down');
    expect(drawnState('blocked')).toBe('blocked');
    expect(drawnState('up')).toBe('up');
  });

  it('prefers the link state mark over a cabling verdict', () => {
    const failedBadCable = edge('e1', 'r1', 'r2', {
      data: {
        state: 'down',
        validationResult: { errors: [{ message: 'crossover' }], warnings: [] },
      },
    });
    syncSimulatorCells(graph, parent, [node('r1'), node('r2', 200)], [failedBadCable], drawnHost);
    expect(graph.getDataModel().getCell('e1')?.value).toBe('\u2715');
  });
});

describe('links between the same two devices (REQ-784)', () => {
  it('TC-3847: draws them side by side, each its own cell, and leaves a lone link as it was', () => {
    const nodes = [node('r1'), node('r2', 300), node('r3', 600)];
    const edges = [edge('m1', 'r1', 'r2'), edge('m2', 'r2', 'r1'), edge('solo', 'r2', 'r3')];
    syncSimulatorCells(graph, parent, nodes, edges, drawnHost);

    const model = graph.getDataModel();
    const view = graph.getView();
    const line = (id: string) =>
      (view.getState(model.getCell(id)!)?.absolutePoints ?? []).map((point) =>
        point ? [Math.round(point.x), Math.round(point.y)] : null,
      );
    expect(model.getCell('m1')?.isEdge()).toBe(true);
    expect(model.getCell('m2')?.isEdge()).toBe(true);
    expect(line('m1').length).toBeGreaterThan(1);
    // Apart along their length, whichever way each runs: their middles are apart.
    const centre = (id: string) => {
      const points = line(id).filter((point): point is number[] => point !== null);
      const sum = points.reduce((acc, [x, y]) => [acc[0]! + x!, acc[1]! + y!], [0, 0]);
      return sum.map((value) => value / points.length);
    };
    const [m1x, m1y] = centre('m1');
    const [m2x, m2y] = centre('m2');
    expect(Math.hypot(m1x! - m2x!, m1y! - m2y!)).toBeGreaterThanOrEqual(8);
    // A lone link gets no bend and the style it always had.
    expect(model.getCell('solo')?.geometry?.points ?? []).toEqual([]);
    expect(model.getCell('solo')?.style).toMatchObject(edgeStyle(edges[2]!));
  });
});
