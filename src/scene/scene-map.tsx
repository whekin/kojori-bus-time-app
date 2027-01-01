import { Image } from 'expo-image';
import React, { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { PixelRatio, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, type GestureTouchEvent } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { HOST } from '@/services/host';

import {
  cameraFitting,
  cameraGivingRoom,
  cameraHolding,
  clampCamera,
  containScale,
  coverScale,
  flightOver,
  flightTime,
  flingAt,
  flingLeft,
  flingTime,
  lookAhead,
  planFlight,
  releaseVelocity,
  SAMPLE_MS,
  slideSpeed,
  worldAt,
  type Camera,
  type Flight,
  type Fling,
  type Sample,
  type Speed,
} from './camera';
import { SCENE_SIZE, type ScenePoint } from './projection';
import { CLOUD_RIM, PROP_IMAGES } from './props.generated';
import { standsBefore } from './front-ink';
import { RouteLines } from './route-lines';
import { SCENE_INK } from './scene-look';
import { useSnowLine } from './use-scene-look';
import type { SceneRoute } from './scene-trip';
import { Tinted, TintedLandmarks, useLandmarksApart, useMapTone } from './tinted';
import {
  bakedLook,
  DP_PER_PIXEL,
  hasArrived,
  INSIDE_LEVEL,
  levelFor,
  LEVELS,
  TILE_BLEED,
  TILE_DP,
  tileArrived,
  tilePixels,
  tilesFor,
  tilesInView,
  tileSource,
  tileStandIn,
  tileSpan,
  TOP_LEVEL,
  type SceneLayer,
  type SceneLook,
  type SceneRect,
  type SnowLine,
  type TileRef,
} from './tiles';

/** Metres in one unit of the tile layer. */
const UNIT = 1 / (LEVELS[TOP_LEVEL]! * DP_PER_PIXEL);
const IN_OUT = Easing.inOut(Easing.cubic);

/**
 * Tiles and markers this far outside the view are ready before they slide in, in dp; a moving map looks further, see
 * `lookAhead`. Every tile takes about 2 MB of graphics memory. Android gives an app 48 bytes for each pixel of the screen, and
 * needing more, it uploads everything again on every frame. Tiles stay out of that count (modules/still-images), layers do not.
 */
const MARGIN = 40;
/** Leave the rounded corners and the shadow along the top edge of the sheet transparent. */
const SHEET_EDGE = 32;
/** How far in from its edge clouds cover the picture, in metres. Flights stay clear of them. */
const CLOUDY = { width: 420, height: 700 };
/** Flying to a place from far out comes at least this close to its usual zoom, or it would stay a speck. */
const LEAST_ZOOM = 0.8;
/** Further out than this part of the usual zoom, streets and signs can no longer be read. */
const LEAST_TO_READ = 0.4;
/**
 * On Android the gesture library reports a cancelled touch halfway through ending the gesture. Failing it then as well
 * crashes the app, for example when the tab swipe takes the finger that was on the map.
 */
const CANCELS_BY_ITSELF = Platform.OS === 'android';
/** A finger that moves less than this is still tapping. */
const TAP_SLOP = 6;
const TAP_MS = 350;
/** A second tap this soon and this near belongs to the first. */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_REACH = 40;
/** Fingers never leave the glass together: the second one, up this soon after the first, still belongs to the pinch. */
const ALONE_MS = 150;
/** A drag slower than this, in dp a second, stops where it was let go. */
const FLING_FROM = 120;
/** The same for a pinch: it goes on by itself if in a second it would zoom at least this much, as a logarithm. */
const ZOOM_FLING_FROM = 0.8;
const FASTEST_ZOOM = 4;
/** A finger put down on a map moving at least this fast, in dp a second, means to stop it, not to tap. */
const STILL_MOVING = 60;
/** When the zoom asks for tiles of another level, the ones on screen stay until those are there. */
const LINGER_MS = 600;
/**
 * A pinch runs through several levels in a moment. Tiles and lines for each would be made only to be thrown away,
 * the heaviest work the map has, so they wait until the zoom holds still this long, or at most the second time.
 */
const ZOOM_SETTLES_MS = 80;
const ZOOM_WAITS_MS = 250;
/**
 * A map flung one way and then back shows again what has just left the view. So the last places seen keep their tiles,
 * no more than this many, until the map has kept still for a while.
 */
const TRAIL = { places: 6, tiles: 14, ms: 2_000 };
/** Sharp tiles of a hidden map are let go after this long. */
const REST_MS = 45_000;

export type SceneCamera = {
  /** The point of the picture that is looked at. */
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** dp per metre. */
  scale: SharedValue<number>;
  /** Size of the view. */
  width: SharedValue<number>;
  height: SharedValue<number>;
};
/** What the camera sees, in whole tiles, refreshed as it crosses into new ones or zooms by a step. `scale` is rounded down to that step. */
export type SceneView = { rect: SceneRect; level: number; scale: number };
/** The same with the part of it that is on screen, and no further. */
type SceneSight = SceneView & { seen: SceneRect };
export type Padding = { top: number; right: number; bottom: number; left: number };
export type SceneMapHandle = {
  /** Goes to a place, keeping the zoom the rider chose unless `reset`. */
  flyTo: (target: ScenePoint, options?: { reset?: boolean }) => void;
  /** Brings all the points into view, no closer than the usual zoom there; the first one alone if it counts more and all of them need a far view. */
  fit: (points: ScenePoint[], padding: Padding, options?: { firstCounts?: boolean }) => void;
  /** Moves no more than it takes for the place to have this much room around it. */
  giveRoom: (place: ScenePoint, room: Padding) => void;
  /** What the map looks at right now, and the size of its view. */
  camera: () => Camera & { width: number; height: number };
};

type SceneMapProps = {
  ref?: Ref<SceneMapHandle>;
  look: SceneLook;
  /** Lines drawn over the picture. */
  routes: SceneRoute[];
  initial: ScenePoint;
  /** The usual zoom at a place, in dp per metre: closer in the city, wider in the hills. */
  scaleAt: (place: ScenePoint) => number;
  maxScale: number;
  /** Off while another tab is in front: the map then keeps only its coarsest tiles. */
  isActive: boolean;
  /** Lets the rider zoom out until the whole picture floats in the view; otherwise it always covers it. */
  wholeWorld?: boolean;
  /** Where the place in hand sits down the view, 0 to 1. */
  focus?: number;
  /** How much of the view other things cover, in dp. At its edges the picture may end there, and zoomed out it stands between them. */
  covered?: { top: number; bottom: number };
  hiddenBottom?: number;
  /** `view` is what the markers were told to draw themselves for. */
  onTap?: (point: ScenePoint, metresPerDp: number, view: SceneView | null) => void;
  /** The rider moved or zoomed the map by hand. */
  onExplore?: () => void;
  onReady?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Stops and buses; see SceneMarker. `view` covers at least the part of the world on screen. */
  children?: (camera: SceneCamera, view: SceneView | null) => React.ReactNode;
};

/** What the fingers are doing. `rest` is a finger that has not moved enough to be anything but a tap. */
type Touch = {
  mode: 'none' | 'rest' | 'drag' | 'zoom' | 'slide';
  at: number;
  x: number;
  y: number;
  /** Distance between two fingers, and the spot of the picture they hold. */
  span: number;
  scale: number;
  world: ScenePoint;
  /** This finger came down right after a tap: lifting it zooms in, sliding it zooms by hand. */
  second: boolean;
  /** This finger stopped a moving map. */
  caught: boolean;
  /** Where the map was flying to when this finger came down. */
  bound: Camera | null;
  /** Two fingers that never moved ask to zoom out. */
  still: boolean;
  /** The pinch this finger was left from: when, where its middle was and how fast it was going. */
  pinch: { at: number; x: number; y: number; speed: Speed } | null;
  samples: Sample[];
};
/** Safari's GestureEvent, which the DOM types leave out. */
type TrackpadPinch = Event & { scale: number; clientX: number; clientY: number };
function clock() {
  'worklet';
  return Date.now();
}
const NO_TOUCH: Touch = {
  mode: 'none', at: 0, x: 0, y: 0, span: 1, scale: 1, world: { x: 0, y: 0 }, second: false, caught: false, bound: null, still: false, pinch: null, samples: [],
};

/**
 * The illustrated world: drag, pinch, double-tap and fling, with live things drawn on top.
 *
 * One handler reads every finger itself. Separate pan and pinch recognizers
 * each wait for their own minimum movement, so a quick pinch started out as a drag.
 */
export function SceneMap({
  ref, look, routes, initial, scaleAt, maxScale, isActive, wholeWorld = false, focus = 0.5, covered, hiddenBottom = 0, onTap, onExplore, onReady, style, testID, children,
}: SceneMapProps) {
  const reduceMotion = useReducedMotion();
  const density = PixelRatio.get();
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const x = useSharedValue(initial.x);
  const y = useSharedValue(initial.y);
  const scale = useSharedValue(scaleAt(initial));
  const mapTone = useMapTone(look, scale);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  // Always the same object: a new one would start the animation of every marker anew.
  const [lens] = useState<SceneCamera>({ x, y, scale, width, height });
  const touch = useSharedValue<Touch>(NO_TOUCH);
  const lastTap = useSharedValue({ at: 0, x: 0, y: 0 });
  const flight = useSharedValue<Flight | null>(null);
  const progress = useSharedValue(0);
  const fling = useSharedValue<Fling | null>(null);
  /** Milliseconds since the map was thrown. */
  const glided = useSharedValue(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [{ view, before, trail }, setViews] = useState<{ view: SceneSight | null; before: SceneView | null; trail: SceneRect[] }>({ view: null, before: null, trail: [] });
  const shown = useRef<SceneSight | null>(null);
  const awaited = useRef<{ view: SceneSight; since: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  function show(next: SceneSight) {
    shown.current = next;
    awaited.current = null;
    setViews(last => (last.view && last.view.level !== next.level
      ? { view: next, before: last.view, trail: [] }
      : { view: next, before: last.before, trail: last.view ? [last.view.seen, ...last.trail].slice(0, TRAIL.places) : [] }));
  }
  function setView(next: SceneSight) {
    const waiting = awaited.current;
    if (!waiting && (!shown.current || shown.current.scale === next.scale)) {
      show(next);
      return;
    }
    const since = waiting?.since ?? Date.now();
    if (waiting) clearTimeout(waiting.timer);
    const left = Math.max(Math.min(ZOOM_SETTLES_MS, since + ZOOM_WAITS_MS - Date.now()), 0);
    awaited.current = { view: next, since, timer: setTimeout(() => show(next), left) };
  }
  useEffect(() => () => {
    if (awaited.current) clearTimeout(awaited.current.timer);
  }, []);
  useEffect(() => {
    if (!before) return;
    const timer = setTimeout(() => setViews(last => (last.before === before ? { ...last, before: null } : last)), LINGER_MS);
    return () => clearTimeout(timer);
  }, [before]);
  useEffect(() => {
    if (!trail.length) return;
    const timer = setTimeout(() => setViews(last => ({ ...last, trail: [] })), TRAIL.ms);
    return () => clearTimeout(timer);
  }, [trail]);
  // Sharp tiles take tens of megabytes, too much to keep for a map behind another tab.
  const [resting, setResting] = useState(!isActive);
  if (isActive && resting) setResting(false);
  useEffect(() => {
    if (isActive) return;
    const timer = setTimeout(() => setResting(true), REST_MS);
    return () => clearTimeout(timer);
  }, [isActive]);

  // Keep the full camera geometry. Only the paint and the tile request window shrink.
  const clipped = Math.max(0, hiddenBottom - SHEET_EDGE);
  const above = covered?.top ?? 0;
  const below = covered?.bottom ?? 0;
  function viewport() {
    'worklet';
    return { width: width.get(), height: height.get(), focus, above, below };
  }
  function limits() {
    'worklet';
    return { least: wholeWorld ? containScale(viewport(), SCENE_SIZE) : coverScale(viewport(), SCENE_SIZE), most: maxScale };
  }
  function camera(): Camera {
    'worklet';
    return { x: x.get(), y: y.get(), scale: scale.get() };
  }
  function lookAt(next: Camera) {
    'worklet';
    const kept = clampCamera(next, viewport(), SCENE_SIZE, limits());
    x.set(kept.x);
    y.set(kept.y);
    scale.set(kept.scale);
  }
  function halt() {
    'worklet';
    cancelAnimation(progress);
    cancelAnimation(glided);
    flight.set(null);
    fling.set(null);
  }
  function isMoving() {
    'worklet';
    const { speed } = fling.get() ?? {};
    return (flight.get() != null && progress.get() < 0.9)
      || (speed != null && Math.hypot(speed.x, speed.y) * flingLeft(glided.get()) > STILL_MOVING);
  }

  function fly(to: Camera) {
    'worklet';
    halt();
    if (!width.get() || reduceMotion) {
      if (width.get()) lookAt(to);
      else {
        // Not laid out yet: the first layout will bring it inside the picture.
        x.set(to.x);
        y.set(to.y);
        scale.set(to.scale);
      }
      return;
    }
    const target = clampCamera(to, viewport(), SCENE_SIZE, limits());
    const plan = planFlight(camera(), target, viewport());
    flight.set(plan);
    progress.set(0);
    progress.set(withTiming(1, { duration: flightTime(plan), easing: IN_OUT }));
  }
  useAnimatedReaction(
    () => progress.get(),
    t => {
      const plan = flight.get();
      if (!plan) return;
      const next = flightOver(plan, viewport(), SCENE_SIZE, CLOUDY, maxScale, t);
      x.set(next.x);
      y.set(next.y);
      scale.set(next.scale);
      if (t >= 1) flight.set(null);
    },
  );
  /** Lets the map go on from under the fingers. */
  function throwFrom(screenX: number, screenY: number, speed: Speed) {
    'worklet';
    const thrown = { world: worldAt(camera(), viewport(), screenX, screenY), x: screenX, y: screenY, scale: scale.get(), speed };
    const duration = flingTime(thrown);
    fling.set(thrown);
    glided.set(0);
    glided.set(withTiming(duration, { duration, easing: Easing.linear }));
  }
  useAnimatedReaction(
    () => glided.get(),
    ms => {
      const thrown = fling.get();
      if (!thrown || !ms) return;
      const next = flingAt(thrown, viewport(), limits(), ms);
      lookAt(next);
      // At the edge of the picture there is nowhere left to go.
      const stuck = (kept: number, wanted: number, speed: number) => !speed || Math.abs(kept - wanted) * next.scale > 1;
      const over = stuck(x.get(), next.x, thrown.speed.x) && stuck(y.get(), next.y, thrown.speed.y) && (!thrown.speed.zoom || ms > ALONE_MS);
      if (over || ms >= flingTime(thrown)) halt();
    },
  );
  useAnimatedReaction(
    () => width.get() * 10_000 + height.get(),
    laidOut => {
      if (laidOut) lookAt(camera());
    },
  );

  function goTo(target: ScenePoint, reset: boolean) {
    'worklet';
    const chosen = reset ? 1 : Math.max(scale.get() / scaleAt({ x: x.get(), y: y.get() }), LEAST_ZOOM);
    fly({ x: target.x, y: target.y, scale: scaleAt(target) * chosen });
  }
  function goToAll(rect: SceneRect, padding: Padding, first: ScenePoint | null) {
    'worklet';
    const usual = scaleAt({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 });
    const all = cameraFitting(rect, viewport(), padding, usual);
    fly(first && all.scale < usual * LEAST_TO_READ
      ? cameraFitting({ left: first.x, right: first.x, top: first.y, bottom: first.y }, viewport(), padding, scaleAt(first))
      : all);
  }
  function giveRoom(place: ScenePoint, room: Padding) {
    'worklet';
    const to = cameraGivingRoom(camera(), viewport(), place, room);
    if (Math.hypot(to.x - x.get(), to.y - y.get()) * to.scale > 1) fly(to);
  }
  useImperativeHandle(ref, () => ({
    flyTo(target, { reset = false } = {}) {
      scheduleOnUI(goTo, { x: target.x, y: target.y }, reset);
    },
    fit(points, padding, { firstCounts = false } = {}) {
      const [first] = points;
      if (!first) return;
      scheduleOnUI(goToAll, {
        left: Math.min(...points.map(point => point.x)),
        top: Math.min(...points.map(point => point.y)),
        right: Math.max(...points.map(point => point.x)),
        bottom: Math.max(...points.map(point => point.y)),
      }, padding, firstCounts ? { x: first.x, y: first.y } : null);
    },
    giveRoom(place, room) {
      scheduleOnUI(giveRoom, { x: place.x, y: place.y }, room);
    },
    camera: () => ({ ...camera(), width: width.get(), height: height.get() }),
  }));

  const ready = useEffectEvent(() => onReady?.());
  const laidOut = size.width > 0;
  useEffect(() => {
    if (laidOut) ready();
  }, [laidOut]);
  function handleLayout(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout;
    width.set(next.width);
    height.set(next.height);
    setSize(previous => (previous.width === next.width && previous.height === next.height
      ? previous
      : { width: next.width, height: next.height }));
  }

  // Which tiles are needed changes far less often than the camera moves, so
  // the view is told only when the camera crosses into new ones. Reanimated runs
  // this again only for shared values named right here, not for those read inside camera() and viewport().
  useAnimatedReaction(
    () => {
      const at = { x: x.get(), y: y.get(), scale: scale.get() };
      const screen = { width: width.get(), height: height.get(), focus };
      if (!screen.width || !screen.height) return null;
      const level = levelFor(at.scale, density);
      const span = tileSpan(level);
      const step = Math.floor(Math.log2(at.scale) * 2);
      const { mode, samples } = touch.get();
      const ahead = lookAhead(slideSpeed(fling.get(), glided.get(), mode === 'drag' ? samples : NO_TOUCH.samples));
      const from = worldAt(at, screen, -MARGIN - ahead.left, -MARGIN - ahead.top);
      const to = worldAt(at, screen, screen.width + MARGIN + ahead.right, screen.height - clipped + MARGIN + ahead.bottom);
      // Whole tiles, so that nothing in sight is left out before the next ones come into view.
      const [left, top, right, bottom] = [from.x, from.y, to.x, to.y].map(edge => Math.floor(edge / span));
      const seenFrom = worldAt(at, screen, 0, 0);
      const seenTo = worldAt(at, screen, screen.width, screen.height - clipped);
      return {
        seen: { left: seenFrom.x, top: seenFrom.y, right: seenTo.x, bottom: seenTo.y },
        rect: { left: left! * span, top: top! * span, right: (right! + 1) * span - 1, bottom: (bottom! + 1) * span - 1 },
        level, scale: 2 ** (step / 2),
        key: [level, step, left, top, right, bottom].join(),
      };
    },
    (next, previous) => {
      if (next && next.key !== previous?.key) scheduleOnRN(setView, { rect: next.rect, seen: next.seen, level: next.level, scale: next.scale });
    },
  );

  function explored() {
    onExplore?.();
  }
  function tapped(point: ScenePoint, metresPerDp: number) {
    onTap?.(point, metresPerDp, view);
  }
  /** Zooms so that the spot under a point of the screen stays there. */
  function zoomBy(factor: number, screenX: number, screenY: number) {
    'worklet';
    const { least, most } = limits();
    const next = Math.min(Math.max(scale.get() * factor, least), most);
    return cameraHolding(worldAt(camera(), viewport(), screenX, screenY), viewport(), screenX, screenY, next);
  }

  /** Takes hold of the map with whatever fingers are down. */
  function hold(fingers: GestureTouchEvent['allTouches'], mode: 'rest' | 'drag' | 'zoom', tap?: Pick<Touch, 'second' | 'caught' | 'bound'>) {
    'worklet';
    const [a, b] = fingers;
    if (!a) return;
    const two = mode === 'zoom' && b;
    const at = { x: two ? (a.x + b.x) / 2 : a.x, y: two ? (a.y + b.y) / 2 : a.y };
    touch.set({
      mode, ...at,
      at: clock(),
      span: two ? Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1) : 1,
      scale: scale.get(),
      world: worldAt(camera(), viewport(), at.x, at.y),
      second: false,
      caught: false,
      bound: null,
      ...tap,
      still: mode === 'zoom' && touch.get().mode === 'rest',
      pinch: null,
      samples: [],
    });
  }
  /** The samples of the last moments and one more. */
  function sampled(samples: Sample[], screenX: number, screenY: number): Sample[] {
    'worklet';
    const at = clock();
    return [...samples.filter(sample => at - sample.at <= SAMPLE_MS), { at, x: screenX, y: screenY, zoom: Math.log(scale.get()) }];
  }

  const gesture = Gesture.Manual()
    .onTouchesDown((event, manager) => {
      const caught = isMoving();
      const bound = flight.get()?.to ?? null;
      halt();
      if (event.allTouches.length >= 2) {
        hold(event.allTouches, 'zoom');
        manager.activate();
        scheduleOnRN(explored);
        return;
      }
      const finger = event.allTouches[0]!;
      const tap = lastTap.get();
      const second = clock() - tap.at < DOUBLE_TAP_MS && Math.hypot(finger.x - tap.x, finger.y - tap.y) < DOUBLE_TAP_REACH;
      hold(event.allTouches, 'rest', { second, caught, bound });
    })
    .onTouchesMove((event, manager) => {
      const now = touch.get();
      const [a, b] = event.allTouches;
      if (!a || now.mode === 'none') return;
      if (b) {
        if (now.mode !== 'zoom') {
          hold(event.allTouches, 'zoom');
          return;
        }
        const span = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const { least, most } = limits();
        const next = Math.min(Math.max(now.scale * (span / now.span), least), most);
        lookAt(cameraHolding(now.world, viewport(), middle.x, middle.y, next));
        if (now.still && Math.abs(span - now.span) < TAP_SLOP && Math.hypot(middle.x - now.x, middle.y - now.y) < TAP_SLOP) return;
        // Taking hold again at every step lets the map answer at once when the
        // fingers turn back after running into the edge or the last zoom.
        touch.set({
          ...now, ...middle, span, scale: scale.get(), still: false, world: worldAt(camera(), viewport(), middle.x, middle.y),
          samples: sampled(now.samples, middle.x, middle.y),
        });
        return;
      }
      if (now.mode === 'rest') {
        if (Math.hypot(a.x - now.x, a.y - now.y) < TAP_SLOP) return;
        manager.activate();
        scheduleOnRN(explored);
        if (now.second) touch.set({ ...now, mode: 'slide' });
        else hold(event.allTouches, 'drag');
        return;
      }
      if (now.mode === 'slide') {
        const { least, most } = limits();
        const next = Math.min(Math.max(now.scale * Math.exp((a.y - now.y) / 120), least), most);
        lookAt(cameraHolding(now.world, viewport(), now.x, now.y, next));
        return;
      }
      if (now.mode === 'drag') {
        lookAt(cameraHolding(now.world, viewport(), a.x, a.y, scale.get()));
        touch.set({
          ...now,
          still: now.still && Math.hypot(a.x - now.x, a.y - now.y) < TAP_SLOP,
          world: worldAt(camera(), viewport(), a.x, a.y),
          samples: sampled(now.samples, a.x, a.y),
        });
      }
    })
    .onTouchesUp((event, manager) => {
      const now = touch.get();
      const lifted = event.changedTouches;
      const left = event.allTouches.filter(finger => !lifted.some(other => other.id === finger.id));
      if (left.length) {
        // One finger of a pinch is up: the other goes on dragging from where it is.
        hold(left, left.length >= 2 ? 'zoom' : 'drag');
        const pinch = now.mode === 'zoom' && left.length === 1 ? { at: clock(), x: now.x, y: now.y, speed: releaseVelocity(now.samples, clock()) } : null;
        touch.set({ ...touch.get(), at: now.at, still: now.still, pinch });
        return;
      }
      touch.set(NO_TOUCH);
      const quick = clock() - now.at < TAP_MS;
      if (now.mode === 'rest') {
        manager.fail();
        if (!quick) return;
        if (now.second) {
          lastTap.set({ at: 0, x: 0, y: 0 });
          // The first tap may have sent the map to a stop: zoom in there, not halfway.
          fly(now.bound ? { ...now.bound, scale: now.bound.scale * 2 } : zoomBy(2, now.x, now.y));
          scheduleOnRN(explored);
        } else {
          lastTap.set({ at: clock(), x: now.x, y: now.y });
          if (!now.caught) scheduleOnRN(tapped, now.world, 1 / scale.get());
        }
        return;
      }
      manager.end();
      if (now.mode !== 'drag' && now.mode !== 'zoom') return;
      if (now.still && quick) {
        fly(zoomBy(0.5, now.x, now.y));
        return;
      }
      if (reduceMotion) return;
      const own = { ...(now.mode === 'zoom' ? now : lifted[0] ?? now), speed: releaseVelocity(now.samples, clock()) };
      const pinched = now.pinch != null && clock() - now.pinch.at < ALONE_MS;
      const from = pinched ? now.pinch! : own;
      const { speed } = from;
      const slides = Math.hypot(speed.x, speed.y) >= FLING_FROM;
      const zooms = (pinched || now.mode === 'zoom') && Math.abs(speed.zoom) >= ZOOM_FLING_FROM;
      if (!slides && !zooms) return;
      throwFrom(from.x, from.y, {
        x: slides ? speed.x : 0, y: slides ? speed.y : 0,
        zoom: zooms ? Math.min(Math.max(speed.zoom, -FASTEST_ZOOM), FASTEST_ZOOM) : 0,
      });
    })
    .onTouchesCancelled((_event, manager) => {
      touch.set(NO_TOUCH);
      if (!CANCELS_BY_ITSELF) manager.fail();
    });

  // A mouse wheel or a trackpad zooms, and the keyboard moves, as on any web map.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    // A trackpad pinch comes as a wheel with Ctrl. The rest may be meant for the page around the app.
    if (!HOST.ownsWheel && !event.ctrlKey) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 18 : 1;
    halt();
    lookAt(zoomBy(Math.exp(-event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002)), event.clientX - box.left, event.clientY - box.top));
    onExplore?.();
  });
  // Safari on a Mac tells of a trackpad pinch in events of its own. `scale` counts from the start of the pinch.
  const onTrackpadPinch = useEffectEvent((event: TrackpadPinch, last: number) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    halt();
    lookAt(zoomBy(event.scale / last, event.clientX - box.left, event.clientY - box.top));
    onExplore?.();
  });
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const middle = [width.get() / 2, height.get() * focus] as const;
    const step = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[event.key];
    const zoom = { '+': 1.5, '=': 1.5, '-': 1 / 1.5 }[event.key];
    if (!step && !zoom) return;
    event.preventDefault();
    if (step) fly({ x: x.get() + step[0]! / scale.get(), y: y.get() + step[1]! / scale.get(), scale: scale.get() });
    else fly(zoomBy(zoom!, ...middle));
    onExplore?.();
  });
  useEffect(() => {
    const node = frame.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !node) return;
    const wheel = (event: WheelEvent) => onWheel(event);
    const key = (event: KeyboardEvent) => onKey(event);
    node.addEventListener('wheel', wheel, { passive: false });
    node.addEventListener('keydown', key);
    let pinched = 1;
    const pinch = (event: Event) => {
      event.preventDefault();
      // An iPhone sends these too, next to the touches that the gesture already reads.
      if (navigator.maxTouchPoints > 0) return;
      const { scale: now } = event as TrackpadPinch;
      if (event.type === 'gesturechange') onTrackpadPinch(event as TrackpadPinch, pinched);
      pinched = now;
    };
    node.addEventListener('gesturestart', pinch, { passive: false });
    node.addEventListener('gesturechange', pinch, { passive: false });
    return () => {
      node.removeEventListener('gesturestart', pinch);
      node.removeEventListener('gesturechange', pinch);
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('keydown', key);
    };
  }, []);

  const worldStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: width.get() / 2 - x.get() * scale.get() },
      { translateY: height.get() * focus - y.get() * scale.get() },
      { scale: scale.get() * UNIT },
    ],
  }));
  // Markers ride on a layer that only slides. Dragging then moves this one
  // view, and the markers themselves change only while zooming.
  const markersStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: width.get() / 2 - x.get() * scale.get() },
      { translateY: height.get() * focus - y.get() * scale.get() },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={frame}
        testID={testID}
        style={[styles.frame, { backgroundColor: SCENE_INK[look].sky }, style]}
        onLayout={handleLayout}
        collapsable={false}
        {...(Platform.OS === 'web' ? { tabIndex: 0 as const } : null)}>
        <View style={[StyleSheet.absoluteFill, { bottom: clipped, overflow: 'hidden' }]} pointerEvents="box-none">
          <Tinted look={look} mapTone={mapTone} style={StyleSheet.absoluteFill}>
            <Animated.View style={[styles.world, worldStyle]}>
              {laidOut ? <Tiles look={look} view={resting ? null : view} before={before} trail={trail} /> : null}
            </Animated.View>
          </Tinted>
          <Animated.View style={[styles.world, worldStyle]} pointerEvents="none">
            {laidOut && !resting && view ? <Lines look={look} routes={routes} view={view} mapTone={mapTone} /> : null}
          </Animated.View>
          <Animated.View style={[styles.world, markersStyle]} pointerEvents="none">{children?.(lens, view)}</Animated.View>
        </View>
      </View>
    </GestureDetector>
  );
}

/**
 * A piece of the picture that never moves, for a card: no fingers, no camera, only the
 * tiles it covers. `at` sits in the middle across and `focus` of the way down.
 */
export function SceneStill({ look, routes, at, scale, focus = 0.5, style, children }: {
  look: SceneLook;
  routes: SceneRoute[];
  at: ScenePoint;
  /** dp per metre. */
  scale: number;
  focus?: number;
  style?: StyleProp<ViewStyle>;
  /** Things standing on the picture, placed with `StillPin`. */
  children?: React.ReactNode;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const left = width / 2 - at.x * scale;
  const top = height * focus - at.y * scale;
  const world = { transform: [{ translateX: left }, { translateY: top }, { scale: scale * UNIT }] };
  const view: SceneView | null = width && height ? {
    rect: { left: -left / scale, top: -top / scale, right: (width - left) / scale, bottom: (height - top) / scale },
    level: levelFor(scale, PixelRatio.get()),
    scale,
  } : null;
  return (
    <View
      style={[styles.frame, { backgroundColor: SCENE_INK[look].sky }, style]}
      onLayout={({ nativeEvent: { layout } }) => setSize(previous => (
        previous.width === layout.width && previous.height === layout.height ? previous : { width: layout.width, height: layout.height }))}
      pointerEvents="none">
      {view ? (
        <>
          <Tinted look={look} style={StyleSheet.absoluteFill}>
            <View style={[styles.world, world]}>
              <Tiles look={look} view={view} underlay={false} levels={[...new Set([Math.min(INSIDE_LEVEL, view.level), view.level])]} />
            </View>
          </Tinted>
          <View style={[styles.world, world]}>
            <Lines look={look} routes={routes} view={view} />
          </View>
          <StillScale.Provider value={scale}>
            <View style={[styles.world, { transform: [{ translateX: left }, { translateY: top }] }]}>{children}</View>
          </StillScale.Provider>
        </>
      ) : null}
    </View>
  );
}

const StillScale = React.createContext(1);

/** Something standing on a `SceneStill`, its foot on `at`. */
export function StillPin({ at, zIndex = 0, children }: { at: ScenePoint; zIndex?: number; children: React.ReactNode }) {
  const scale = React.useContext(StillScale);
  return <View style={[styles.marker, { zIndex, transform: [{ translateX: at.x * scale }, { translateY: at.y * scale }] }]}>{children}</View>;
}

const WHOLE_WORLD: SceneRect = { left: 0, top: 0, right: SCENE_SIZE.width - 1, bottom: SCENE_SIZE.height - 1 };

/** Whether the clouds may be in sight. */
function nearEdge({ left, top, right, bottom }: SceneRect) {
  return left < CLOUDY.width || top < CLOUDY.height || right > SCENE_SIZE.width - CLOUDY.width || bottom > SCENE_SIZE.height - CLOUDY.height;
}

/** The part two rectangles share. */
function overlap(a: SceneRect, b: SceneRect): SceneRect | null {
  const rect = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return rect.left < rect.right && rect.top < rect.bottom ? rect : null;
}

function Tiles({ look, view, before = null, trail = [], underlay = true, levels }: {
  look: SceneLook;
  view: SceneView | null;
  /** What was in view at another level a moment ago. */
  before?: SceneView | null;
  /** Places at this level that have just left the view, the latest first. */
  trail?: SceneRect[];
  /** The whole world at its coarsest underneath, for a map that can be flung. */
  underlay?: boolean;
  /** Levels to draw, for a picture that does not move. */
  levels?: number[];
}) {
  const baked = bakedLook(look);
  const snowLine = useSnowLine();
  const has = (key: string) => tileSource(baked, 'art', key, snowLine) != null;
  // The whole world at its coarsest always lies underneath, so a fast fling
  // shows a soft picture instead of holes.
  const tiles = new Map(underlay ? tilesFor(WHOLE_WORLD, 0, has).map(tile => [tile.key, tile]) : []);
  const stays = view && before ? overlap(view.rect, before.rect) : null;
  const inView = !view ? [] : [
    ...(levels ? levels.flatMap(level => tilesFor(view.rect, level, has)) : tilesInView(baked, view.rect, view.level, snowLine)),
    ...(stays ? tilesFor(stays, before!.level, has) : []),
  ];
  for (const tile of inView) tiles.set(tile.key, tile);
  const full = tiles.size + TRAIL.tiles;
  for (const tile of view ? trail.flatMap(place => tilesFor(place, view.level, has)) : []) {
    if (tiles.size < full) tiles.set(tile.key, tile);
  }
  return (
    <>
      <TileLevels look={baked} snowLine={snowLine} layer="art" tiles={[...tiles.values()]} />
      {/* The picture ends in clouds, not in a straight edge. */}
      {!view || nearEdge(view.rect) ? (
        <Image
          source={PROP_IMAGES[`${baked}-clouds`]}
          accessible={false}
          alt=""
          cachePolicy="memory"
          contentFit="fill"
          style={styles.clouds}
        />
      ) : null}
    </>
  );
}

/**
 * The trip's lines, and the handmade places that rise in front of the ones passing behind them. Where the
 * tone lies over the whole picture these places are all there, so that each keeps its colours at any zoom.
 */
function Lines({ look, routes, view, mapTone }: {
  look: SceneLook;
  routes: SceneRoute[];
  view: SceneView;
  mapTone?: ReturnType<typeof useMapTone>;
}) {
  const baked = bakedLook(look);
  const snowLine = useSnowLine();
  const all = useLandmarksApart(look, mapTone);
  if (!routes.length && !all) return null;
  const raised = tilesFor(view.rect, view.level, key => tileSource(baked, 'art', key, snowLine) != null)
    .filter(tile => tileSource(baked, 'front', tile.key, snowLine) != null && (all || standsBefore(tile, routes)));
  return (
    <>
      {routes.length ? <RouteLines look={look} routes={routes} level={view.level} rect={view.rect} /> : null}
      {raised.length ? (
        <TintedLandmarks look={look} mapTone={mapTone}>
          <TileLevels look={baked} snowLine={snowLine} layer="front" tiles={raised} />
        </TintedLandmarks>
      ) : null}
    </>
  );
}

/** Tiles of one layer, the sharper levels over the coarser ones. */
function TileLevels({ look, snowLine, layer, tiles }: { look: SceneLook; snowLine: SnowLine; layer: SceneLayer; tiles: TileRef[] }) {
  return LEVELS.map((pixels, level) => (
    <View key={level} style={[styles.world, { transform: [{ scale: LEVELS[TOP_LEVEL]! / pixels }] }]}>
      {tiles.filter(tile => tile.level === level).map(tile => (
        <Tile key={`${look}/${tile.key}`} look={look} snowLine={snowLine} layer={layer} tile={tile} />
      ))}
    </View>
  ));
}

/** A long fade keeps the soft picture under a tile in sight, so only one that has never been on screen has it. */
const FADE_MS = { new: 140, known: 50 };
/** A tile that could not be downloaded is asked for again after this long, then twice as long, and so on. */
const RETRY_MS = 4_000;
const LONGEST_RETRY_MS = 120_000;

const Tile = React.memo(function Tile({ look, snowLine, layer, tile }: { look: SceneLook; snowLine: SnowLine; layer: SceneLayer; tile: TileRef }) {
  const [attempt, setAttempt] = useState({ count: 0, failed: false });
  useEffect(() => {
    if (!attempt.failed) return;
    const wait = Math.min(RETRY_MS * 2 ** attempt.count, LONGEST_RETRY_MS);
    const timer = setTimeout(() => setAttempt({ count: attempt.count + 1, failed: false }), wait);
    return () => clearTimeout(timer);
  }, [attempt]);
  const source = tileSource(look, layer, tile.key, snowLine);
  if (source == null) return null;
  const { width, height } = tilePixels(tile);
  const online = typeof source === 'object';
  return (
    <Image
      key={attempt.count}
      source={source}
      placeholder={online ? tileStandIn(look, layer, tile.key) : undefined}
      placeholderContentFit="fill"
      accessible={false}
      alt=""
      cachePolicy={online ? 'memory-disk' : 'memory'}
      contentFit="fill"
      // Half the memory on Android: see MARGIN. The places in front need to be see-through.
      decodeFormat={layer === 'art' ? 'rgb' : 'argb'}
      transition={layer === 'front' ? 0 : online && !hasArrived(source.uri) ? FADE_MS.new : FADE_MS.known}
      onLoad={online && layer === 'art' ? () => tileArrived(source.uri) : undefined}
      onError={online ? () => setAttempt(({ count }) => ({ count, failed: true })) : undefined}
      style={{
        position: 'absolute',
        left: tile.column * TILE_DP - TILE_BLEED * DP_PER_PIXEL,
        top: tile.row * TILE_DP - TILE_BLEED * DP_PER_PIXEL,
        width: (width + TILE_BLEED * 2) * DP_PER_PIXEL,
        height: (height + TILE_BLEED * 2) * DP_PER_PIXEL,
      }}
    />
  );
});

/** Zoomed out this far, signs and buses start to shrink so they leave some of the map visible. */
const SMALLER_BELOW = 0.16;
const SMALLEST_AT = 0.03;
const SMALLEST = 0.62;

/** How much smaller markers are drawn at this zoom. */
export function markerSize(scale: number) {
  'worklet';
  const far = Math.min(Math.max((scale - SMALLEST_AT) / (SMALLER_BELOW - SMALLEST_AT), 0), 1);
  return SMALLEST + (1 - SMALLEST) * far;
}

/** Puts a marker on its point of the picture, keeping its size whatever the zoom, except far out. */
export function markerStyle(x: number, y: number, scale: number, steady: boolean) {
  'worklet';
  return { transform: [{ translateX: x * scale }, { translateY: y * scale }, { scale: steady ? 1 : markerSize(scale) }] };
}
type MarkerProps = {
  zIndex?: number;
  /** `point` leaves the content to place itself around the point; `center` puts its middle there. */
  anchor?: 'point' | 'center';
  /** With `onPress`, a button for screen readers and the keyboard. Fingers are read by the map itself. */
  label?: string;
  onPress?: () => void;
  children: React.ReactNode;
};

/** Something live standing on the picture. */
export function SceneMarker({ camera, at, glideMs = 0, steady = false, ...marker }: MarkerProps & {
  camera: SceneCamera;
  at: ScenePoint;
  /** Time to slide to a new place; 0 jumps there. */
  glideMs?: number;
  /** Keeps its size far out too, for things to read. */
  steady?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(at.x);
  const y = useSharedValue(at.y);
  const duration = reduceMotion ? 0 : glideMs;
  useEffect(() => {
    const config = { duration, easing: Easing.linear };
    x.set(duration ? withTiming(at.x, config) : at.x);
    y.set(duration ? withTiming(at.y, config) : at.y);
  }, [at.x, at.y, duration, x, y]);
  const style = useAnimatedStyle(() => markerStyle(x.get(), y.get(), camera.scale.get(), steady));
  return <MarkerStand {...marker} style={style} />;
}

/** A marker whose place comes from an animated `markerStyle`. */
export function MarkerStand({ zIndex = 0, anchor = 'point', label, onPress, style, children }: MarkerProps & {
  style: AnimatedStyle<ViewStyle>;
}) {
  return (
    <Animated.View style={[styles.marker, { zIndex }, style]}>
      {anchor === 'center' ? <View style={styles.centred}>{children}</View> : children}
      {onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.target} /> : null}
    </Animated.View>
  );
}

const MARKER_BOX = 120;
const TARGET = 44;
const styles = StyleSheet.create({
  frame: { overflow: 'hidden', ...(Platform.OS === 'web' ? { cursor: 'grab' as 'pointer' } : null) },
  world: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: 'top left' },
  clouds: {
    position: 'absolute', left: -CLOUD_RIM / UNIT, top: -CLOUD_RIM / UNIT,
    width: (SCENE_SIZE.width + CLOUD_RIM * 2) / UNIT, height: (SCENE_SIZE.height + CLOUD_RIM * 2) / UNIT,
  },
  marker: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: 'top left' },
  centred: {
    position: 'absolute', left: -MARKER_BOX / 2, top: -MARKER_BOX / 2,
    width: MARKER_BOX, height: MARKER_BOX, alignItems: 'center', justifyContent: 'center',
  },
  target: { position: 'absolute', left: -TARGET / 2, top: -TARGET * 0.75, width: TARGET, height: TARGET },
});
