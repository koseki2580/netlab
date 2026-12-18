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

import { snakePositions } from '../../../src/utils/phoneLayout';
import { clearPhonePlaces } from '../../../src/utils/phoneLayoutClear';

export { linksThroughDevices } from '../../../src/utils/phoneLayoutClear';

const ROW_GAP = 110;

interface Device {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
}
interface Link {
  readonly id: string;
  readonly source: string;
  readonly target: string;
}

/** Clear places for the exercise's devices; three to a row where no grid draws it cleanly. */
export function exercisePhonePlaces(topology: {
  readonly nodes: readonly Device[];
  readonly edges: readonly Link[];
}): Record<string, { x: number; y: number }> {
  return (
    clearPhonePlaces(topology, ROW_GAP, { fourColumnsRowMore: false }) ??
    snakePositions(topology.nodes, ROW_GAP)
  );
}
