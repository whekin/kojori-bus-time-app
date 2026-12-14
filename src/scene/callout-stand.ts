/** The callout of a bus, in dp. */
export const CALLOUT_WIDTH = 260;
/** Until it is measured: two lines of name and two under them. */
export const CALLOUT_HEIGHT = 106;
/** From the foot of the bus to the callout over its roof, or under its number. */
const UP = 34;
const DOWN = 38;
const EDGE = 10;
/** It slides this far off the middle of its bus at most. */
const ASIDE = CALLOUT_WIDTH / 2 - 18;
/** The rows of buttons along the bottom of the free map, and up its right side. */
const BUTTONS = { bottom: 58, right: 60 };

type Free = { width: number; height: number; top: number; bottom: number };

/** Where the foot of a tapped bus has to be for its callout to stand whole over the roof, as room left around it. */
export function calloutRoom({ top, bottom }: { top: number; bottom: number }) {
  return {
    top: top + EDGE + CALLOUT_HEIGHT + UP,
    right: BUTTONS.right + EDGE + CALLOUT_WIDTH / 2 - ASIDE,
    bottom: bottom + 24,
    left: EDGE + CALLOUT_WIDTH / 2 - ASIDE,
  };
}

/**
 * Where the callout stands from the foot of its bus, which is `across` and `down` the view. It keeps clear of what
 * covers the map, of the buttons and of the edges, but leaves together with its bus.
 */
export function calloutStand(across: number, down: number, height: number, { width, height: tall, top, bottom }: Free) {
  'worklet';
  const least = EDGE + CALLOUT_WIDTH / 2;
  const most = Math.max(width - BUTTONS.right - least, least);
  const aside = Math.min(Math.max(across, least), most) - across;
  const over = top + EDGE + height + UP - down;
  const under = down + DOWN + height + BUTTONS.bottom + EDGE - (tall - bottom);
  return {
    x: Math.min(Math.max(aside, -ASIDE), ASIDE) - CALLOUT_WIDTH / 2,
    // Over the roof, or under the wheels. With room for neither it comes down over the bus itself.
    y: over > 0 && under <= 0 ? DOWN : -UP - height + Math.min(Math.max(over, 0), EDGE + height + UP),
  };
}
