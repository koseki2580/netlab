/**
 * Where an exercise's devices stand on a phone (REQ-665).
 *
 * The shared phone arrangement folds the devices three to a row in reading
 * order, whatever joins them. Three PCs and their switch then stood in one row
 * and the canvas, which draws a link along its first device's row and then up
 * or down to the second, drew PC1's link through PC2 and PC3: the learner saw a
 * chain of PCs instead of a star. Here the places are searched for the same
 * grid with the links in mind.
 *
 * A clean grid often needed a row more than three to a row would take, and a
 * phone gives the exercise's picture only what its brief leaves, about 240px:
 * three rows were drawn so small that the names and addresses fell to 5px
 * (TC-721). Before a row is added, four columns standing closer are tried.
 */

interface Device {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
}
interface Link {
  readonly id: string;
  readonly source: string;
  readonly target: string;
}
type Places = Record<string, { x: number; y: number }>;

interface Grid {
  readonly columns: number;
  readonly gap: number;
}
/** Three to a row, 125 apart. */
const THREE: Grid = { columns: 3, gap: 125 };
/** Four, closer, when three would need another row: no wider than a phone draws at full size. */
const FOUR: Grid = { columns: 4, gap: 95 };
const ROW_GAP = 110;
/** A device's drawn box, about, with a margin so a link does not graze it. */
const BOX = { width: 76, height: 82 };

type Segment = readonly [number, number, number, number];

/** The line the canvas draws: along the source's row, then up or down to the target. */
function drawn(a: { x: number; y: number }, b: { x: number; y: number }): Segment[] {
  if (a.x === b.x || a.y === b.y) return [[a.x, a.y, b.x, b.y]];
  return [
    [a.x, a.y, b.x, a.y],
    [b.x, a.y, b.x, b.y],
  ];
}

function crossesBox([x1, y1, x2, y2]: Segment, at: { x: number; y: number }): boolean {
  const halfWidth = BOX.width / 2;
  const halfHeight = BOX.height / 2;
  return (
    Math.max(x1, x2) > at.x - halfWidth &&
    Math.min(x1, x2) < at.x + halfWidth &&
    Math.max(y1, y2) > at.y - halfHeight &&
    Math.min(y1, y2) < at.y + halfHeight
  );
}

/** Each link whose line passes through a device it does not connect, as "link through device". */
export function linksThroughDevices(
  links: readonly Link[],
  places: Readonly<Record<string, { readonly x: number; readonly y: number }>>,
): string[] {
  return links.flatMap((link) => {
    const a = places[link.source];
    const b = places[link.target];
    if (!a || !b) return [];
    const line = drawn(a, b);
    return Object.entries(places)
      .filter(([id]) => id !== link.source && id !== link.target)
      .filter(([, at]) => line.some((segment) => crossesBox(segment, at)))
      .map(([id]) => `${link.id} through ${id}`);
  });
}

/** How much of two links' lines lies on top of each other, or whether they cross. */
function tangle(first: readonly Segment[], second: readonly Segment[]): number {
  let cost = 0;
  for (const [ax1, ay1, ax2, ay2] of first) {
    for (const [bx1, by1, bx2, by2] of second) {
      const overlapX =
        Math.min(Math.max(ax1, ax2), Math.max(bx1, bx2)) -
        Math.max(Math.min(ax1, ax2), Math.min(bx1, bx2));
      const overlapY =
        Math.min(Math.max(ay1, ay2), Math.max(by1, by2)) -
        Math.max(Math.min(ay1, ay2), Math.min(by1, by2));
      if (overlapX < 0 || overlapY < 0) continue;
      // Along the same line: worse than a crossing, the two read as one link.
      if (overlapX > 0 || overlapY > 0) cost += 3;
      else cost += 1;
    }
  }
  return cost;
}

/** The order the wide picture reads in: left to right, then top to bottom. */
const readingOrder = (devices: readonly Device[]) =>
  [...devices].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);

export function exercisePhonePlaces(topology: {
  readonly nodes: readonly Device[];
  readonly edges: readonly Link[];
}): Places {
  const devices = readingOrder(topology.nodes);
  const fewest = Math.ceil(devices.length / THREE.columns);
  // Fewer rows first, three to a row where that draws as few: the picture's
  // height is what a phone runs out of. One more row only where no grid of
  // fewer rows draws it cleanly.
  const tries = (
    [
      [THREE, fewest],
      [FOUR, Math.ceil(devices.length / FOUR.columns)],
      [THREE, fewest + 1],
      [THREE, fewest + 2],
    ] as [Grid, number][]
  ).sort((a, b) => a[1] - b[1]);
  for (const [grid, rows] of tries) {
    const places = arrange(devices, topology.edges, rows, grid);
    if (linksThroughDevices(topology.edges, places).length === 0) return places;
  }
  return arrange(devices, topology.edges, fewest, THREE);
}

function arrange(
  devices: readonly Device[],
  links: readonly Link[],
  rows: number,
  { columns, gap }: Grid,
): Places {
  const cells = Array.from({ length: rows * columns }, (_, cell) => ({
    x: (cell % columns) * gap,
    y: Math.floor(cell / columns) * ROW_GAP,
  }));
  const placesOf = (seats: readonly number[]): Places =>
    Object.fromEntries(devices.map((device, index) => [device.id, { ...cells[seats[index]!]! }]));

  const cost = (seats: readonly number[]): number => {
    const places = placesOf(seats);
    const lines = links.flatMap((link) => {
      const a = places[link.source];
      const b = places[link.target];
      return a && b ? [{ link, line: drawn(a, b) }] : [];
    });
    let total = 1000 * linksThroughDevices(links, places).length;
    lines.forEach(({ link, line }, index) => {
      for (const [x1, y1, x2, y2] of line) total += (Math.abs(x2 - x1) + Math.abs(y2 - y1)) / 25;
      for (const other of lines.slice(index + 1)) {
        const shared = [other.link.source, other.link.target].some(
          (id) => id === link.source || id === link.target,
        );
        total += (shared ? 4 : 40) * tangle(line, other.line);
      }
    });
    // Keep the wide picture's left-to-right and top-to-bottom sense where it costs nothing.
    devices.forEach((a, i) => {
      devices.slice(i + 1).forEach((b, offset) => {
        const pa = places[a.id]!;
        const pb = places[devices[i + 1 + offset]!.id]!;
        if ((a.position.x - b.position.x) * (pa.x - pb.x) < 0) total += 1;
        if ((a.position.y - b.position.y) * (pa.y - pb.y) < 0) total += 1;
      });
    });
    return total;
  };

  // Swap the contents of two places while that helps, from a few fixed starts:
  // the same exercise is always drawn the same way.
  let best: number[] = [];
  let bestCost = Infinity;
  for (let start = 0; start < cells.length; start += 1) {
    const seats = devices.map((_, index) => (index + start) % cells.length);
    let current = cost(seats);
    for (let improved = true; improved; ) {
      improved = false;
      for (let a = 0; a < cells.length; a += 1) {
        for (let b = a + 1; b < cells.length; b += 1) {
          const swapped = seats.map((seat) => (seat === a ? b : seat === b ? a : seat));
          const next = cost(swapped);
          if (next < current - 1e-9) {
            seats.splice(0, seats.length, ...swapped);
            current = next;
            improved = true;
          }
        }
      }
    }
    if (current < bestCost) {
      best = [...seats];
      bestCost = current;
    }
  }
  const places = placesOf(best);
  // An empty first row or column would only push the drawing off centre.
  const left = Math.min(...Object.values(places).map((place) => place.x));
  const top = Math.min(...Object.values(places).map((place) => place.y));
  return Object.fromEntries(
    Object.entries(places).map(([id, place]) => [id, { x: place.x - left, y: place.y - top }]),
  );
}
