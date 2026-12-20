/**
 * Where an exercise's devices stand on a phone (REQ-665).
 *
 * The shared phone arrangement folds the devices three to a row in reading
 * order, whatever joins them. Three PCs and their switch then stood in one row
 * and the canvas, which draws a link along its first device's row and then up
 * or down to the second, drew PC1's link through PC2 and PC3: the learner saw a
 * chain of PCs instead of a star. Here the places are searched for the same
 * grid with the links in mind — the search the lessons' phone arrangement uses
 * (`clearPhonePlaces`, REQ-761).
 *
 * A clean grid often needed a row more than three to a row would take, and a
 * phone gives the exercise's picture only what its brief leaves, about 240px:
 * three rows were drawn so small that the names and addresses fell to 5px
 * (TC-721). Before a row is added, four columns standing closer are tried.
 */

import type { TopologySnapshot } from '../../../src/types/topology';
import { snakePositions } from '../../../src/utils/phoneLayout';
import { clearPhonePlaces } from '../../../src/utils/phoneLayoutClear';
import { diagramNotes } from './diagramNotes';

export { linksThroughDevices } from '../../../src/utils/phoneLayoutClear';

const ROW_GAP = 110;
/**
 * A router's addresses are drawn under its box, a line each (`diagramNotes`):
 * 4px below the 88px box, 12.5px a line, and 4px clear of the next row. Two
 * lines did not fit in the 22px a row leaves, and the school router's second
 * address ran into the switch below it; that row and the ones under it move down.
 */
const DEVICE_HEIGHT = 88;
const NOTE_LINE = 12.5;
const NOTE_MARGIN = 4;

/** Clear places for the exercise's devices; three to a row where no grid draws it cleanly. */
export function exercisePhonePlaces(
  topology: TopologySnapshot,
): Record<string, { x: number; y: number }> {
  const places =
    clearPhonePlaces(topology, ROW_GAP, { fourColumnsRowMore: false }) ??
    snakePositions(topology.nodes, ROW_GAP);
  return withRoomForNotes(topology, places);
}

/** Each row moved down by what the notes of the rows above it need beyond the row gap. */
function withRoomForNotes(
  topology: TopologySnapshot,
  places: Record<string, { x: number; y: number }>,
): Record<string, { x: number; y: number }> {
  const under = new Map<number, number>();
  for (const note of diagramNotes(topology)) {
    const at = places[note.nodeId];
    if (!at || note.underAddress) continue;
    const needed = DEVICE_HEIGHT + 2 * NOTE_MARGIN + NOTE_LINE * note.lines.length;
    under.set(at.y, Math.max(under.get(at.y) ?? 0, Math.ceil(needed - ROW_GAP)));
  }
  if (![...under.values()].some((extra) => extra > 0)) return places;
  const rows = [...new Set(Object.values(places).map((place) => place.y))].sort((a, b) => a - b);
  const shift = new Map<number, number>();
  let total = 0;
  for (const row of rows) {
    shift.set(row, total);
    total += Math.max(0, under.get(row) ?? 0);
  }
  return Object.fromEntries(
    Object.entries(places).map(([id, place]) => [
      id,
      { x: place.x, y: place.y + shift.get(place.y)! },
    ]),
  );
}
