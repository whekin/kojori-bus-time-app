/**
 * - `compact`: phones; bottom tab bar, one screen at a time.
 * - `medium`: tablets in portrait, unfolded foldables, narrow desktop windows;
 *   a side rail and a centred column.
 * - `expanded`: tablets in landscape and desktops; the rail, the active screen
 *   in a side panel, and the live map beside it.
 */
export type LayoutClass = 'compact' | 'medium' | 'expanded';

export const MEDIUM_MIN_WIDTH = 600;
export const EXPANDED_MIN_WIDTH = 1024;
export const RAIL_WIDTH = 84;
export const PANEL_WIDTH = 420;
/** Widest a single screen grows in the medium layout. */
export const MEDIUM_COLUMN_WIDTH = 680;

export function layoutClassFor(width: number): LayoutClass {
  if (width >= EXPANDED_MIN_WIDTH) return 'expanded';
  if (width >= MEDIUM_MIN_WIDTH) return 'medium';
  return 'compact';
}

/** Shortest side, in dp, from which a device counts as a tablet or unfolded foldable. */
export const ROTATING_MIN_SHORT_SIDE = 600;

/**
 * Tablets and unfolded foldables follow the device's rotation; phones stay in
 * portrait, which their layout is made for. Judged by the physical screen, so a
 * tablet in split screen still rotates.
 */
export function rotatesFreely(screen: { width: number; height: number }) {
  return Math.min(screen.width, screen.height) >= ROTATING_MIN_SHORT_SIDE;
}
