/**
 * REQ-801: where two devices are joined by more than one link, the packet's dot
 * travels the link the trace crossed, not the first one drawn between them.
 */
import { describe, expect, it } from 'vitest';
import type { Graph } from '@maxgraph/core';
import type { NetlabEdge } from '../../types/topology';
import { edgesTakenFirst, travelPath } from './PacketMarker';

/** A view of the cells: each device a point, each link its drawn points. */
function fakeGraph(cells: Record<string, { x: number; y: number } | { x: number; y: number }[]>) {
  return {
    getDataModel: () => ({ getCell: (id: string) => (id in cells ? { id } : null) }),
    getView: () => ({
      getState: (cell: { id: string }) => {
        const value = cells[cell.id]!;
        return Array.isArray(value)
          ? { absolutePoints: value }
          : { getCenterX: () => value.x, y: value.y };
      },
    }),
  } as unknown as Graph;
}

const graph = fakeGraph({
  sw: { x: 0, y: 0 },
  server: { x: 100, y: 0 },
  'po1-fa0-1': [
    { x: 10, y: -10 },
    { x: 90, y: -10 },
  ],
  'po1-fa0-2': [
    { x: 10, y: 10 },
    { x: 90, y: 10 },
  ],
});

const edges: NetlabEdge[] = [
  { id: 'po1-fa0-1', source: 'sw', target: 'server', sourceHandle: 'fa0/1' },
  { id: 'po1-fa0-2', source: 'sw', target: 'server', sourceHandle: 'fa0/2' },
];

describe('the packet on one of two links between the same devices', () => {
  it('TC-3896: a hop over the second link puts the dot on the second link’s points', () => {
    const path = travelPath(graph, edgesTakenFirst(edges, ['po1-fa0-2']), ['server', 'sw']);
    expect(path).toEqual([
      { x: 100, y: 0 },
      { x: 90, y: 10 },
      { x: 10, y: 10 },
      { x: 0, y: 0 },
    ]);
  });

  it('TC-3896: with no link named, the first drawn is taken as before', () => {
    const path = travelPath(graph, edgesTakenFirst(edges, []), ['sw', 'server']);
    expect(path).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: -10 },
      { x: 90, y: -10 },
      { x: 100, y: 0 },
    ]);
  });
});
