/**
 * Kind of network segment an area represents. The four named kinds get their
 * own colour in the canvas and legend; any other string is accepted and drawn
 * in a neutral colour.
 */
export type AreaType =
  | 'private'
  | 'public'
  | 'dmz'
  | 'management'
  | (string & Record<never, never>);

/** Where and how an area's background rectangle is drawn on the canvas. */
export interface AreaVisualConfig {
  /** Left edge of the rectangle, in canvas coordinates (px at zoom 1). */
  x: number;
  /** Top edge of the rectangle, in canvas coordinates (px at zoom 1). */
  y: number;
  /** Rectangle width, in px at zoom 1. */
  width: number;
  /** Rectangle height, in px at zoom 1. */
  height: number;
  /** CSS colour (rgba/hex) for the background. Defaults to the colour of the area's `type`. */
  color?: string;
  /** Label drawn on the area. Defaults to the area's `name`. */
  label?: string;
}

/** A named network segment (subnet) drawn as a background behind its devices. */
export interface NetworkArea {
  /** Unique area id; nodes refer to it through `data.areaId`. */
  id: string;
  /** Display name, shown in the area legend and as the default label. */
  name: string;
  /** Kind of segment; picks the area's default colour. */
  type: AreaType;
  /** The area's subnet in CIDR notation, e.g. `'10.0.0.0/24'`. */
  subnet: string;
  /** Ids of the nodes that belong to this area. */
  devices: string[];
  /**
   * Position and size of the background rectangle. Without it the area is
   * drawn at (0, 0) with a size of 300 × 400 px.
   */
  visualConfig?: AreaVisualConfig;
}
