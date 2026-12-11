import { describe, expect, it } from 'vitest';
import { dnsLabTopology } from './dnsFixture';

/** A device's box as drawn: about 96 units square from its position. */
const BOX = 96;
const SERVERS = ['root', 'com', 'example'] as const;

function crossesBox(
  from: { x: number; y: number },
  to: { x: number; y: number },
  box: { x: number; y: number },
): boolean {
  for (let step = 0; step <= 100; step += 1) {
    const x = from.x + ((to.x - from.x) * step) / 100;
    const y = from.y + ((to.y - from.y) * step) / 100;
    if (x > box.x && x < box.x + BOX && y > box.y && y < box.y + BOX) return true;
  }
  return false;
}

// TC-3431 — the canvas draws a cable as right-angled segments, so a cable
// between two devices in one row or one column is a single straight line.
describe('the DNS lab diagram', () => {
  it('gives each server a straight cable from R1 that crosses no other server', () => {
    const nodes = dnsLabTopology().nodes;
    const at = (id: string) => nodes.find((node) => node.id === id)!.position;
    const centre = (id: string) => ({ x: at(id).x + BOX / 2, y: at(id).y + BOX / 2 });
    for (const server of SERVERS) {
      const inLine =
        centre('router').x === centre(server).x || centre('router').y === centre(server).y;
      expect(inLine, `R1 and ${server} share a row or a column`).toBe(true);
      for (const other of SERVERS.filter((candidate) => candidate !== server)) {
        expect(
          crossesBox(centre('router'), centre(server), at(other)),
          `R1 → ${server} crosses ${other}`,
        ).toBe(false);
      }
    }
  });
});
