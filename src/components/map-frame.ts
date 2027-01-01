type Edges = { top: number; bottom: number };

/** The most of the open strip of a map that the room around what is shown there may take. */
const MOST_FRAME = 0.6;

/**
 * The room around a set of points brought into view, on top of what the header and the sheet cover. On a low strip the
 * room gives way: kept whole, it would leave nothing for the points, and the map would show half the country.
 */
export function frameWithin<T extends Edges>(frame: T, covered: Edges, height: number): T {
  const strip = Math.max(height - covered.top - covered.bottom, 0);
  const share = Math.min(1, (strip * MOST_FRAME) / (frame.top + frame.bottom));
  return { ...frame, top: covered.top + frame.top * share, bottom: covered.bottom + frame.bottom * share };
}
