/** REQ-665 — an exercise's devices on a phone, with no link drawn through another device (TC-3590). */
import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../templates';
import { exercisePhonePlaces, linksThroughDevices } from './exercisePhoneLayout';

const SEEDS = [0, 1, 2, 3, 4, 5];

describe('TC-3590: no link of an exercise diagram passes through a device it does not connect', () => {
  for (const template of TEMPLATES) {
    it(`${template.id}: on a phone, four columns at most`, () => {
      for (const seed of SEEDS) {
        const { start } = template.generate(seed);
        const places = exercisePhonePlaces(start);
        expect(Object.keys(places).sort(), `seed ${seed}`).toEqual(
          start.nodes.map((node) => node.id).sort(),
        );
        expect(linksThroughDevices(start.edges, places), `seed ${seed}`).toEqual([]);
        expect(new Set(Object.values(places).map((p) => p.x)).size).toBeLessThanOrEqual(4);
        // Drawn no wider than a phone fits at a readable size.
        const xs = Object.values(places).map((p) => p.x);
        expect(Math.max(...xs) - Math.min(...xs), `seed ${seed}`).toBeLessThanOrEqual(315);
        // Two devices never share a place.
        expect(new Set(Object.values(places).map((p) => `${p.x},${p.y}`)).size).toBe(
          start.nodes.length,
        );
      }
    });

    it(`${template.id}: where the exercise puts them on a wide screen`, () => {
      for (const seed of SEEDS) {
        const { start } = template.generate(seed);
        const places = Object.fromEntries(start.nodes.map((node) => [node.id, node.position]));
        expect(linksThroughDevices(start.edges, places), `seed ${seed}`).toEqual([]);
      }
    });
  }

  it('draws a star of three PCs, a router and a server in two rows, not three', () => {
    // Three rows on the phone's short canvas drew the names and addresses 5px high (TC-721).
    const template = TEMPLATES.find((each) => each.id === 'l1-host-address')!;
    for (const seed of SEEDS) {
      const { start } = template.generate(seed);
      const places = exercisePhonePlaces(start);
      expect(new Set(Object.values(places).map((p) => p.y)).size, `seed ${seed}`).toBe(2);
      expect(linksThroughDevices(start.edges, places), `seed ${seed}`).toEqual([]);
    }
  });

  it('finds the link the old arrangement drew through two PCs', () => {
    // Three PCs in a row above their switch: PC1's link ran along the row, behind PC2 and PC3.
    const places = { pc1: { x: 0, y: 0 }, pc2: { x: 125, y: 0 }, sw: { x: 125, y: 110 } };
    expect(linksThroughDevices([{ id: 'e', source: 'pc1', target: 'sw' }], places)).toEqual([
      'e through pc2',
    ]);
  });
});
