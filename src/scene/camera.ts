/**
 * Camera math for the illustrated map. Everything here runs on the UI thread
 * on every frame of a gesture or a flight, so it only works on plain numbers.
 *
 * A camera looks at the point `x, y` of the picture, at `scale` dp a metre. On
 * screen that point sits in the middle across and `focus` of the way down. Something may
 * cover the view for `above` dp at its top and `below` at its bottom: the picture may end there.
 */
export type Camera = { x: number; y: number; scale: number };
export type Viewport = { width: number; height: number; focus: number; above?: number; below?: number };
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

/** The zoom at which the whole world fits into the open part of the view. */
export function containScale(view: Viewport, world: World) {
  'worklet';
  return Math.min(view.width / world.width, Math.max(view.height - (view.above ?? 0) - (view.below ?? 0), 1) / world.height);
}

/** The nearest camera that stays within the zoom limits and shows nothing past the edge it can avoid. */
export function clampCamera(camera: Camera, view: Viewport, world: World, { least, most }: ZoomLimits): Camera {
  'worklet';
  const scale = Math.min(Math.max(camera.scale, least), most);
  const half = view.width / 2 / scale;
  return {
    x: clampAxis(camera.x, half, half, world.width),
    y: clampAxis(
      camera.y,
      (view.height * view.focus - (view.above ?? 0)) / scale,
      (view.height * (1 - view.focus) - (view.below ?? 0)) / scale,
      world.height,
    ),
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

/** The camera moved just enough for a place to have this much room around it, at the same zoom. The top comes first. */
export function cameraGivingRoom(
  now: Camera,
  view: Viewport,
  place: { x: number; y: number },
  room: { top: number; right: number; bottom: number; left: number },
): Camera {
  'worklet';
  const across = view.width / 2 + (place.x - now.x) * now.scale;
  const down = view.height * view.focus + (place.y - now.y) * now.scale;
  return cameraHolding(
    place, view,
    Math.max(Math.min(across, view.width - room.right), room.left),
    Math.max(Math.min(down, view.height - room.bottom), room.top),
    now.scale,
  );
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

/** Where a finger was, or the middle of two, and how far the map was zoomed in by then: the logarithm of its scale. */
export type Sample = { at: number; x: number; y: number; zoom: number };
/** Speeds a second: across and down in dp, and zooming in the logarithm of the scale. */
export type Speed = { x: number; y: number; zoom: number };

/** Samples older than this say nothing about the moment of letting go. */
export const SAMPLE_MS = 100;
/** The last samples count most: a flick is fastest at its end. */
const RECENT_MS = 18;

/** How fast the fingers were going when they left the glass. */
export function releaseVelocity(samples: Sample[], now: number): Speed {
  'worklet';
  const recent = samples.filter(sample => now - sample.at <= SAMPLE_MS);
  const last = recent[recent.length - 1];
  // Fingers that rested before lifting were placing the map, not throwing it.
  if (!last || last.at - recent[0]!.at < 8 || now - last.at > 60) return { x: 0, y: 0, zoom: 0 };
  // The slope of the line that fits the samples best.
  let [weight, at, x, y, zoom] = [0, 0, 0, 0, 0];
  for (const sample of recent) {
    const w = Math.exp((sample.at - last.at) / RECENT_MS);
    weight += w;
    at += w * (sample.at - last.at);
    x += w * sample.x;
    y += w * sample.y;
    zoom += w * sample.zoom;
  }
  let [spread, dx, dy, dzoom] = [0, 0, 0, 0];
  for (const sample of recent) {
    const w = Math.exp((sample.at - last.at) / RECENT_MS);
    const t = sample.at - last.at - at / weight;
    spread += w * t * t;
    dx += w * t * (sample.x - x / weight);
    dy += w * t * (sample.y - y / weight);
    dzoom += w * t * (sample.zoom - zoom / weight);
  }
  return { x: (dx / spread) * 1000, y: (dy / spread) * 1000, zoom: (dzoom / spread) * 1000 };
}

/** A map let go while it moved. It keeps the spot `world` under a point of the screen that slides on and slows down. */
export type Fling = { world: { x: number; y: number }; x: number; y: number; scale: number; speed: Speed };

/** In this many milliseconds a fling loses two thirds of its speed. Zooming stops sooner, or it would run away. */
const GLIDE_MS = 500;
const ZOOM_GLIDE_MS = 120;
/** Slower than this, in dp a second, nobody sees it move. */
const STANDS = 6;

/** The share of its speed that a fling has left after `ms`. */
export function flingLeft(ms: number) {
  'worklet';
  return Math.exp(-ms / GLIDE_MS);
}

/**
 * Tiles are asked for this long before a moving map gets to them, but no further ahead than so many dp. On a Galaxy S25
 * one is there 50 to 70 ms after it is asked for, and then has to fade in.
 */
const AHEAD_MS = 200;
const MOST_AHEAD = 480;

/** How much further than the view to look, in dp on each side: the picture slides by `speed`, so new parts come in opposite. */
export function lookAhead(speed: { x: number; y: number }) {
  'worklet';
  const reach = (perSecond: number) => Math.min(Math.max(perSecond, 0) * (AHEAD_MS / 1000), MOST_AHEAD);
  return { left: reach(speed.x), right: reach(-speed.x), top: reach(speed.y), bottom: reach(-speed.y) };
}

/** How fast the map slides now, in dp a second: thrown, or pulled by a finger. */
export function slideSpeed(fling: Fling | null, flungMs: number, pulled: Sample[]) {
  'worklet';
  if (fling) return { x: fling.speed.x * flingLeft(flungMs), y: fling.speed.y * flingLeft(flungMs) };
  const first = pulled[0];
  const last = pulled[pulled.length - 1];
  if (!first || !last || last.at - first.at < 8) return { x: 0, y: 0 };
  const seconds = (last.at - first.at) / 1000;
  return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
}

export function flingTime({ speed }: Fling) {
  'worklet';
  return Math.max(Math.log(Math.hypot(speed.x, speed.y) / STANDS) * GLIDE_MS, speed.zoom ? ZOOM_GLIDE_MS * 4 : 0, 0);
}

/**
 * The camera after `ms` of a fling. Worked out from the start every time, so that it goes equally far on a screen of 60
 * and of 120 frames a second; `withDecay` slows down a little on every frame.
 */
export function flingAt({ world, x, y, scale, speed }: Fling, view: Viewport, { least, most }: ZoomLimits, ms: number): Camera {
  'worklet';
  const gone = (GLIDE_MS / 1000) * (1 - flingLeft(ms));
  const zoomed = speed.zoom * (ZOOM_GLIDE_MS / 1000) * (1 - Math.exp(-ms / ZOOM_GLIDE_MS));
  const next = Math.min(Math.max(scale * Math.exp(zoomed), least), most);
  return cameraHolding(world, view, x + speed.x * gone, y + speed.y * gone, next);
}
