/* @vitest-environment jsdom */
/**
 * TC-3040: the spanning-tree triangle (drawn by the STP and RSTP lessons) is
 * drawn as a triangle. The canvas routes every link with maxGraph's orthogonal
 * style; laid out as before, A–C and B–C ran along one line into a "T" and the
 * blocked mark sat at the junction. Here the real maxGraph routes the links of
 * the wide and the phone arrangement, and no two links may share a stretch.
 */
import { Graph } from '@maxgraph/core';
import { describe, expect, it } from 'vitest';
import { syncSimulatorCells } from '../../src/components/engine/simulatorGraphModel';
import type { NetworkTopology } from '../../src/types/topology';
import { buildStpDemoTopology, STP_PHONE_POSITIONS } from './StpLoopDemo';

interface Point {
  x: number;
  y: number;
}
type Segment = readonly [Point, Point];

/** The drawn route of every link, as maxGraph lays it out with devices of this size. */
function routes(topology: NetworkTopology, size: { width: number; height: number }) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const graph = new Graph(host);
  syncSimulatorCells(graph, graph.getDefaultParent(), topology.nodes, topology.edges, () => ({
    element: document.createElement('div'),
    ...size,
  }));
  const model = graph.getDataModel();
  return new Map(
    topology.edges.map((edge) => {
      const points = (graph.getView().getState(model.getCell(edge.id)!)?.absolutePoints ??
        []) as Point[];
      const segments: Segment[] = points.slice(1).map((point, i) => [points[i]!, point] as const);
      return [edge.id, segments];
    }),
  );
}

/** Two axis-parallel segments that run along the same line for more than a point. */
function overlap([a1, a2]: Segment, [b1, b2]: Segment): boolean {
  const span = (p: number, q: number) => [Math.min(p, q), Math.max(p, q)] as const;
  const shared = (p: readonly [number, number], q: readonly [number, number]) =>
    Math.min(p[1], q[1]) - Math.max(p[0], q[0]) > 1;
  if (a1.x === a2.x && b1.x === b2.x && Math.abs(a1.x - b1.x) < 1) {
    return shared(span(a1.y, a2.y), span(b1.y, b2.y));
  }
  if (a1.y === a2.y && b1.y === b2.y && Math.abs(a1.y - b1.y) < 1) {
    return shared(span(a1.x, a2.x), span(b1.x, b2.x));
  }
  return false;
}

function onPhone(topology: NetworkTopology): NetworkTopology {
  return {
    ...topology,
    nodes: topology.nodes.map((node) => {
      const place = STP_PHONE_POSITIONS[node.id];
      return place ? { ...node, position: { ...place } } : node;
    }),
  };
}

describe('TC-3040: the three switches are drawn as a triangle, each link on its own route', () => {
  const arrangements = { wide: buildStpDemoTopology(), phone: onPhone(buildStpDemoTopology()) };
  const sizes = [
    { width: 80, height: 80 },
    { width: 96, height: 76 },
    { width: 110, height: 92 },
  ];

  for (const [name, topology] of Object.entries(arrangements)) {
    for (const size of sizes) {
      it(`${name}, devices ${size.width}×${size.height}: no two links share a stretch`, () => {
        const drawn = routes(topology, size);
        const ids = [...drawn.keys()];
        const shared: string[] = [];
        ids.forEach((a, i) =>
          ids.slice(i + 1).forEach((b) => {
            if (drawn.get(a)!.some((sa) => drawn.get(b)!.some((sb) => overlap(sa, sb)))) {
              shared.push(`${a}/${b}`);
            }
          }),
        );
        expect(shared).toEqual([]);
        // Every link is drawn, so each blocked one carries its own mark.
        for (const id of ['e-ab', 'e-ac', 'e-bc']) expect(drawn.get(id)!.length).toBeGreaterThan(0);
      });
    }
  }
});
