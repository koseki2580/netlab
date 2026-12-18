import { describe, expect, it } from 'vitest';
import { terminalNetwork } from '../terminal/terminalNetwork';
import { arrangeForPhone, snakePositions } from './phoneLayout';
import { linksThroughDevices } from './phoneLayoutClear';

const at = (id: string, x: number, y: number) => ({ id, position: { x, y } });
const link = (source: string, target: string) => ({ id: `${source}-${target}`, source, target });

const placesOf = (topology: {
  nodes: readonly { id: string; position: { x: number; y: number } }[];
}) => Object.fromEntries(topology.nodes.map((node) => [node.id, node.position]));

// REQ-761: the automatic phone arrangement draws no link through a device it does not connect.
describe('the phone arrangement keeps links clear of other devices', () => {
  it('TC-3795: the terminal lesson’s three hosts on one switch are not drawn as a chain', () => {
    const topology = terminalNetwork();
    const arranged = arrangeForPhone(topology);
    expect(linksThroughDevices(topology.edges, placesOf(arranged))).toEqual([]);
    // No more than four to a row and three rows: as wide and tall as the plain fold.
    const places = Object.values(placesOf(arranged));
    expect(Math.max(...places.map((place) => place.x))).toBeLessThanOrEqual(285);
    expect(new Set(places.map((place) => place.y)).size).toBeLessThanOrEqual(3);
  });

  it('TC-3795: a star of three hosts on a switch keeps each host’s own line to it', () => {
    const topology = {
      nodes: [at('a', 0, 0), at('b', 0, 100), at('c', 0, 200), at('sw', 200, 100)],
      edges: [link('a', 'sw'), link('b', 'sw'), link('c', 'sw')],
    };
    const arranged = arrangeForPhone(topology);
    expect(linksThroughDevices(topology.edges, placesOf(arranged))).toEqual([]);
  });

  it('TC-3796: a chain that was already clear keeps the plain three-to-a-row fold', () => {
    const nodes = [
      at('client', 60, 200),
      at('r1', 260, 200),
      at('r2', 460, 200),
      at('server', 660, 200),
    ];
    const topology = {
      nodes,
      edges: [link('client', 'r1'), link('r1', 'r2'), link('r2', 'server')],
    };
    expect(placesOf(arrangeForPhone(topology))).toEqual(snakePositions(nodes));
  });

  it('TC-3796: the same network is always drawn the same way', () => {
    const first = placesOf(arrangeForPhone(terminalNetwork()));
    expect(placesOf(arrangeForPhone(terminalNetwork()))).toEqual(first);
  });
});

// REQ-778: the faster search finds the places the first one did.
describe('the link-clear search, counted on flat arrays', () => {
  it('TC-3835: the terminal lesson keeps the places it had before the search was made faster', () => {
    expect(placesOf(arrangeForPhone(terminalNetwork()))).toEqual({
      client: { x: 0, y: 110 },
      laptop: { x: 0, y: 220 },
      dhcp: { x: 190, y: 220 },
      'sw-a': { x: 95, y: 220 },
      router: { x: 95, y: 0 },
      'sw-b': { x: 190, y: 0 },
      dns: { x: 285, y: 0 },
      www: { x: 190, y: 110 },
    });
  });
});
