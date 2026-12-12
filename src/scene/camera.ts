/**
 * Camera math for the illustrated map. Everything here runs on the UI thread
 * on every frame of a gesture or a flight, so it only works on plain numbers.
 *
 * A camera looks at the point `x, y` of the picture, at `scale` dp a metre. On
 * screen that point sits in the middle across and `focus` of the way down.
 */
export type Camera = { x: number; y: number; scale: number };
export type Viewport = { width: number; height: number; focus: number };
export type World = { width: number; height: number };
export type ZoomLimits = { least: number; most: number };

function clampAxis(value: number, before: number, after: number, size: number) {
  'worklet';
  // A view wider than the world has nowhere to go: centre the world in it.
  return before + after >= size ? (size + before - after) / 2 : Math.min(Math.max(value, before), size - after);
}

/** The zoom at which the world just covers the view. Any further out, its edges show. */
export function coverScale(view: Viewport, world: World) {
  'worklet';
  return Math.max(view.width / world.width, view.height / world.height);
}

/** The zoom at which the whole world fits into the view. */
export function containScale(view: Viewport, world: World) {
  'worklet';
  return Math.min(view.width / world.width, view.height / world.height);
}

/** The nearest camera that stays within the zoom limits and shows nothing past the edge it can avoid. */
export function clampCamera(camera: Camera, view: Viewport, world: World, { least, most }: ZoomLimits): Camera {
  'worklet';
  const scale = Math.min(Math.max(camera.scale, least), most);
  const half = view.width / 2 / scale;
  return {
    x: clampAxis(camera.x, half, half, world.width),
    y: clampAxis(camera.y, (view.height * view.focus) / scale, (view.height * (1 - view.focus)) / scale, world.height),
    scale,
  };
}

/** The point of the picture under a point of the screen. */
export function worldAt(camera: Camera, view: Viewport, screenX: number, screenY: number) {
  'worklet';
  return {
    x: camera.x + (screenX - view.width / 2) / camera.scale,
    y: camera.y + (screenY - view.height * view.focus) / camera.scale,
  };
}

/** The camera at `scale` that keeps a point of the picture under a point of the screen. */
export function cameraHolding(point: { x: number; y: number }, view: Viewport, screenX: number, screenY: number, scale: number): Camera {
  'worklet';
  return {
    x: point.x - (screenX - view.width / 2) / scale,
    y: point.y - (screenY - view.height * view.focus) / scale,
    scale,
  };
}

/** The camera that shows a whole rectangle of the picture inside the view minus its padding. */
export function cameraFitting(
  rect: { left: number; top: number; right: number; bottom: number },
  view: Viewport,
  padding: { top: number; right: number; bottom: number; left: number },
  most: number,
): Camera {
  'worklet';
  const across = Math.max(view.width - padding.left - padding.right, 1);
  const down = Math.max(view.height - padding.top - padding.bottom, 1);
  const scale = Math.min(across / Math.max(rect.right - rect.left, 1), down / Math.max(rect.bottom - rect.top, 1), most);
  const middle = { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
  return cameraHolding(middle, view, padding.left + across / 2, padding.top + down / 2, scale);
}

export type Flight = {
  from: Camera;
  to: Camera;
  /** Length of the trip as the eye feels it: zooming and moving count alike. */
  length: number;
  /** Set when the camera also travels, not only zooms. */
  rise: { start: number; end: number; distance: number } | null;
};

/** How strongly a long trip rises on its way; the value people like best in the paper below. */
const CURVE = 1.42;

/**
 * Plans a smooth trip that rises for the long way and comes down again, after
 * van Wijk and Nuij, "Smooth and efficient zooming and panning".
 */
export function planFlight(from: Camera, to: Camera, view: Viewport): Flight {
  'worklet';
  const start = view.width / from.scale;
  const end = view.width / to.scale;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (distance * Math.min(from.scale, to.scale) < 1) {
    return { from, to, length: Math.abs(Math.log(end / start)) / CURVE, rise: null };
  }
  const square = CURVE * CURVE;
  const at = (width: number, sign: 1 | -1) => {
    const b = (end * end - start * start + sign * square * square * distance * distance) / (2 * width * square * distance);
    return Math.log(Math.sqrt(b * b + 1) - b);
  };
  const r0 = at(start, 1);
  const r1 = at(end, -1);
  return { from, to, length: (r1 - r0) / CURVE, rise: { start: r0, end: r1, distance } };
}

/** The camera after `t` (0 to 1) of a flight. */
export function flightAt({ from, to, length, rise }: Flight, view: Viewport, t: number): Camera {
  'worklet';
  if (t >= 1) return to;
  if (t <= 0) return from;
  if (!rise) return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, scale: from.scale * (to.scale / from.scale) ** t };
  const start = view.width / from.scale;
  const now = CURVE * length * t + rise.start;
  const width = (start * Math.cosh(rise.start)) / Math.cosh(now);
  const gone = (start / (CURVE * CURVE)) * (Math.cosh(rise.start) * Math.tanh(now) - Math.sinh(rise.start));
  const along = Math.min(Math.max(gone / rise.distance, 0), 1);
  return { x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along, scale: view.width / width };
}

/** How far inside the picture a view stays on each axis, at most `rim`. */
function roomAround(camera: Camera, view: Viewport, world: World, rim: World): World {
  'worklet';
  const from = worldAt(camera, view, 0, 0);
  const to = worldAt(camera, view, view.width, view.height);
  return {
    width: Math.min(Math.max(Math.min(from.x, world.width - to.x), 0), rim.width),
    height: Math.min(Math.max(Math.min(from.y, world.height - to.y), 0), rim.height),
  };
}

/**
 * What to show after `t` of a flight. A long flight wants to rise and swing past the
 * edge of the picture; it stays inside, and `rim` metres clear of it wherever its two
 * ends allow.
 */
export function flightOver(flight: Flight, view: Viewport, world: World, rim: World, most: number, t: number): Camera {
  'worklet';
  const { from, to } = flight;
  const end = roomAround(t < 0.5 ? from : to, view, world, rim);
  const away = Math.min(Math.min(Math.max(t, 0), Math.max(1 - t, 0)) * 5, 1);
  const eased = away * away * (3 - 2 * away);
  const edge = { x: end.width + (rim.width - end.width) * eased, y: end.height + (rim.height - end.height) * eased };
  const inner = { width: world.width - edge.x * 2, height: world.height - edge.y * 2 };
  const least = Math.min(coverScale(view, inner), from.scale, to.scale);
  const at = flightAt(flight, view, t);
  const kept = clampCamera({ ...at, x: at.x - edge.x, y: at.y - edge.y }, view, inner, { least, most });
  return { x: kept.x + edge.x, y: kept.y + edge.y, scale: kept.scale };
}

/** Long enough to follow with the eye, short enough not to wait for. */
export function flightTime({ length }: Flight) {
  'worklet';
  return Math.min(Math.max(240 + length * 300, 300), 1500);
}

export type Sample = { at: number; x: number; y: number };

/** How fast the finger was going when it left the glass, in dp a second. */
export function releaseVelocity(samples: Sample[], now: number) {
  'worklet';
  const recent = samples.filter(sample => now - sample.at <= 100);
  const first = recent[0];
  const last = recent[recent.length - 1];
  // A finger that rested before lifting was placing the map, not throwing it.
  if (!first || !last || last.at - first.at < 12 || now - last.at > 50) return { x: 0, y: 0 };
  const seconds = (last.at - first.at) / 1000;
  return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
}
