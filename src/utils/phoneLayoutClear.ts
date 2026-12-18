/**
 * A phone arrangement that draws no link through a device it does not connect
 * (REQ-761).
 *
 * The plain phone arrangement folds the devices three to a row in reading
 * order, whatever joins them. The canvas draws a link along its first device's
 * row and then up or down to the second, so in a network that is not a chain
 * a link ran through the devices standing between its ends: in the Terminal
 * lesson the client's link to its switch crossed the laptop and the DHCP
 * server, and the learner read a chain of hosts instead of a star.
 *
 * Here the same grid is searched with the links in mind, the way the
 * exercises' phone layout does (REQ-665). Fewer rows are tried first, and four
 * closer columns before another row: a phone gives the diagram about 280px of
 * height, and every row more shrinks the names and addresses on the devices
 * (TC-721).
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
/** Three to a row, 125 apart: the plain arrangement's grid. */
const THREE: Grid = { columns: 3, gap: 125 };
/** Four, closer, when three would need another row: no wider than a phone draws at full size. */
const FOUR: Grid = { columns: 4, gap: 95 };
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

/**
 * How much of two links' lines lies on top of each other, or whether they
 * cross: `parts` segments of four numbers from `first` and from `second` in `lines`.
 */
function tangle(
  lines: Float64Array,
  first: number,
  firstParts: number,
  second: number,
  secondParts: number,
): number {
  let cost = 0;
  for (let i = 0; i < firstParts; i += 1) {
    const a = first + i * 4;
    const ax1 = lines[a]!;
    const ay1 = lines[a + 1]!;
    const ax2 = lines[a + 2]!;
    const ay2 = lines[a + 3]!;
    for (let j = 0; j < secondParts; j += 1) {
      const b = second + j * 4;
      const bx1 = lines[b]!;
      const by1 = lines[b + 1]!;
      const bx2 = lines[b + 2]!;
      const by2 = lines[b + 3]!;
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

/** How `clearPhonePlaces` searches. */
export interface ClearPlacesOptions {
  /**
   * Try four closer columns on one row more than four need, before three on a
   * row more (default `true`). The exercises' diagrams search without it (REQ-665).
   */
  readonly fourColumnsRowMore?: boolean;
}

/**
 * Places on the phone grid from which no link is drawn through another
 * device, or `null` when no grid of up to two rows more than the fewest has
 * any. `rowGap` is the distance between rows.
 */
export function clearPhonePlaces(
  topology: { readonly nodes: readonly Device[]; readonly edges: readonly Link[] },
  rowGap: number,
  { fourColumnsRowMore = true }: ClearPlacesOptions = {},
): Places | null {
  // The search takes a moment on a phone; a lesson that is arranged again
  // (its fault switched, the phone turned back) finds its places here.
  const key = JSON.stringify([
    rowGap,
    fourColumnsRowMore,
    topology.nodes.map((node) => [node.id, node.position.x, node.position.y]),
    topology.edges.map((link) => [link.id, link.source, link.target]),
  ]);
  if (!FOUND.has(key)) {
    if (FOUND.size >= 64) FOUND.clear();
    FOUND.set(key, search(topology, rowGap, fourColumnsRowMore));
  }
  const found = FOUND.get(key);
  return found ? copyOf(found) : null;
}

const FOUND = new Map<string, Places | null>();

const copyOf = (places: Places): Places =>
  Object.fromEntries(Object.entries(places).map(([id, place]) => [id, { ...place }]));

function search(
  topology: { readonly nodes: readonly Device[]; readonly edges: readonly Link[] },
  rowGap: number,
  fourColumnsRowMore: boolean,
): Places | null {
  const devices = readingOrder(topology.nodes);
  if (devices.length === 0) return null;
  const fewest = Math.ceil(devices.length / THREE.columns);
  const fewestOfFour = Math.ceil(devices.length / FOUR.columns);
  // Fewer rows first, three to a row where that draws as few (the sort keeps
  // that order among tries of as many rows).
  const tries = (
    [
      [THREE, fewest],
      [FOUR, fewestOfFour],
      ...(fourColumnsRowMore ? [[FOUR, fewestOfFour + 1]] : []),
      [THREE, fewest + 1],
      [THREE, fewest + 2],
    ] as [Grid, number][]
  ).sort((a, b) => a[1] - b[1]);
  for (const [grid, rows] of tries) {
    const places = arrange(devices, topology.edges, rows, grid, rowGap);
    if (linksThroughDevices(topology.edges, places).length === 0) return places;
  }
  return null;
}

function arrange(
  devices: readonly Device[],
  links: readonly Link[],
  rows: number,
  { columns, gap }: Grid,
  rowGap: number,
): Places {
  const cellCount = rows * columns;
  const cellX = Array.from({ length: cellCount }, (_, cell) => (cell % columns) * gap);
  const cellY = Array.from({ length: cellCount }, (_, cell) => Math.floor(cell / columns) * rowGap);
  const count = devices.length;

  // The links by device index, the links whose ends are both drawn.
  const indexOf = new Map(devices.map((device, index) => [device.id, index]));
  const sources: number[] = [];
  const targets: number[] = [];
  for (const link of links) {
    const a = indexOf.get(link.source);
    const b = indexOf.get(link.target);
    if (a === undefined || b === undefined) continue;
    sources.push(a);
    targets.push(b);
  }
  const linkCount = sources.length;

  // The wide picture's order of each two devices, left to right and top to bottom.
  const wideX: number[] = [];
  const wideY: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = devices[i]!.position;
    for (let j = i + 1; j < count; j += 1) {
      const b = devices[j]!.position;
      wideX.push(a.x - b.x);
      wideY.push(a.y - b.y);
    }
  }

  // The score is counted on flat arrays, every link's line as up to two
  // segments of four numbers: it runs for every swap tried, while a phone
  // draws the lesson, and allocating there made the first layout slow.
  const px = new Float64Array(count);
  const py = new Float64Array(count);
  const lines = new Float64Array(linkCount * 8);
  const parts = new Uint8Array(linkCount);
  const halfWidth = BOX.width / 2;
  const halfHeight = BOX.height / 2;

  const cost = (seats: Int32Array): number => {
    for (let i = 0; i < count; i += 1) {
      px[i] = cellX[seats[i]!]!;
      py[i] = cellY[seats[i]!]!;
    }
    for (let l = 0; l < linkCount; l += 1) {
      const ax = px[sources[l]!]!;
      const ay = py[sources[l]!]!;
      const bx = px[targets[l]!]!;
      const by = py[targets[l]!]!;
      const o = l * 8;
      lines[o] = ax;
      lines[o + 1] = ay;
      lines[o + 2] = bx;
      if (ax === bx || ay === by) {
        lines[o + 3] = by;
        parts[l] = 1;
      } else {
        // Along the source's row, then up or down to the target (`drawn`).
        lines[o + 3] = ay;
        lines[o + 4] = bx;
        lines[o + 5] = ay;
        lines[o + 6] = bx;
        lines[o + 7] = by;
        parts[l] = 2;
      }
    }
    let total = 0;
    for (let l = 0; l < linkCount; l += 1) {
      const source = sources[l]!;
      const target = targets[l]!;
      const o = l * 8;
      for (let other = 0; other < count; other += 1) {
        if (other === source || other === target) continue;
        const x = px[other]!;
        const y = py[other]!;
        for (let part = 0; part < parts[l]!; part += 1) {
          const p = o + part * 4;
          const x1 = lines[p]!;
          const y1 = lines[p + 1]!;
          const x2 = lines[p + 2]!;
          const y2 = lines[p + 3]!;
          if (
            Math.max(x1, x2) > x - halfWidth &&
            Math.min(x1, x2) < x + halfWidth &&
            Math.max(y1, y2) > y - halfHeight &&
            Math.min(y1, y2) < y + halfHeight
          ) {
            total += 1000;
            break;
          }
        }
      }
      for (let part = 0; part < parts[l]!; part += 1) {
        const p = o + part * 4;
        total +=
          (Math.abs(lines[p + 2]! - lines[p]!) + Math.abs(lines[p + 3]! - lines[p + 1]!)) / 25;
      }
      for (let next = l + 1; next < linkCount; next += 1) {
        const s2 = sources[next]!;
        const t2 = targets[next]!;
        const shared = s2 === source || s2 === target || t2 === source || t2 === target;
        total += (shared ? 4 : 40) * tangle(lines, o, parts[l]!, next * 8, parts[next]!);
      }
    }
    // Keep the wide picture's left-to-right and top-to-bottom sense where it costs nothing.
    let pair = 0;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        if (wideX[pair]! * (px[i]! - px[j]!) < 0) total += 1;
        if (wideY[pair]! * (py[i]! - py[j]!) < 0) total += 1;
        pair += 1;
      }
    }
    return total;
  };

  // Swap the contents of two places while that helps, from a few fixed starts:
  // the same lesson is always drawn the same way.
  const seats = new Int32Array(count);
  const holder = new Int32Array(cellCount);
  let best = new Int32Array(count);
  let bestCost = Infinity;
  for (let start = 0; start < cellCount; start += 1) {
    holder.fill(-1);
    for (let index = 0; index < count; index += 1) {
      seats[index] = (index + start) % cellCount;
      holder[seats[index]!] = index;
    }
    let current = cost(seats);
    for (let improved = true; improved; ) {
      improved = false;
      for (let a = 0; a < cellCount; a += 1) {
        for (let b = a + 1; b < cellCount; b += 1) {
          const atA = holder[a]!;
          const atB = holder[b]!;
          // Two empty places: swapping them changes nothing.
          if (atA < 0 && atB < 0) continue;
          if (atA >= 0) seats[atA] = b;
          if (atB >= 0) seats[atB] = a;
          const next = cost(seats);
          if (next < current - 1e-9) {
            holder[a] = atB;
            holder[b] = atA;
            current = next;
            improved = true;
          } else {
            if (atA >= 0) seats[atA] = a;
            if (atB >= 0) seats[atB] = b;
          }
        }
      }
    }
    if (current < bestCost) {
      best = seats.slice();
      bestCost = current;
    }
  }
  const places: Places = Object.fromEntries(
    devices.map((device, index) => [
      device.id,
      { x: cellX[best[index]!]!, y: cellY[best[index]!]! },
    ]),
  );
  // An empty first row or column would only push the drawing off centre.
  const left = Math.min(...Object.values(places).map((place) => place.x));
  const top = Math.min(...Object.values(places).map((place) => place.y));
  return Object.fromEntries(
    Object.entries(places).map(([id, place]) => [id, { x: place.x - left, y: place.y - top }]),
  );
}
