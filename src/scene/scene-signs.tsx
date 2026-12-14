import React, { useCallback, useEffect, useRef } from 'react';

import { useI18n } from '@/hooks/use-i18n';

import type { ScenePoint } from './projection';
import { SceneMarker, type SceneCamera, type SceneView } from './scene-map';
import { StopPlace, type SignKind } from './scene-pins';
import type { PlacedStop } from './scene-trip';
import { spread } from './spread';
import type { SceneLook } from './tiles';

/** `rank` 0 always shows; the rest make room for each other, lowest first. */
export type SceneSign = PlacedStop & { kind: SignKind; rank: number };

/** Signs closer than this to a more important one wait until the rider zooms in, in dp. */
const SIGN_GAP_DP = 30;
/** Zoomed out further than this many dp a metre, only the stops that matter are left. */
const ORDINARY_FROM = 0.11;
/** Ranks from here on are ordinary stops. */
export const ORDINARY_RANK = 5;
/** A sign this near to a bus is in its way: half a bus to either side, its height up, and down past the number under it. */
const BUS_REACH_DP = { side: 30, up: 24, down: 52 };
/** A finger this near a sign or a bus means it. */
export const TAP_REACH_DP = 34;
const PLATE_DP: Record<SignKind, number> = { here: 51, look: 51, saved: 18, stop: 14 };

/** A bus this many metres behind a sign still stops in front of its post. */
const PULL_UP_M = 45;
/**
 * Drawing order. Signs and buses go by where they stand: lower on the picture is
 * nearer to the viewer and covers what is behind. The rider and what opens on a tap lie over everything.
 */
export function depth(place: ScenePoint, what: 'sign' | 'bus' | 'rider' | 'callout') {
  return Math.round(place.y) + { sign: 1, bus: PULL_UP_M, rider: 20_000, callout: 40_000 }[what];
}

const Sign = React.memo(function Sign({ camera, look, sign, name, busHere, onPress }: {
  camera: SceneCamera;
  look: SceneLook;
  sign: SceneSign;
  name: string;
  busHere: boolean;
  onPress?: (sign: SceneSign) => void;
}) {
  return (
    <SceneMarker camera={camera} at={sign} zIndex={depth(sign, 'sign')} label={name} onPress={onPress && (() => onPress(sign))}>
      <StopPlace look={look} kind={sign.kind} mode={sign.mode} heading={sign.heading} busHere={busHere} />
    </SceneMarker>
  );
});

/** The signs that are drawn: what `SceneSigns` shows and a finger can hit. */
export function signsInView(signs: SceneSign[], view: SceneView | null) {
  return spread(
    signs.filter(sign => {
      if (sign.rank === 0) return true;
      if (!view || (sign.rank >= ORDINARY_RANK && view.scale < ORDINARY_FROM)) return false;
      const { left, top, right, bottom } = view.rect;
      return sign.x > left && sign.x < right && sign.y > top && sign.y < bottom;
    }),
    SIGN_GAP_DP / (view?.scale ?? 1),
  );
}

/** Whether a bus is at a sign. A small one hides then. */
export function busAt(sign: ScenePoint, buses: ScenePoint[], scale: number) {
  return buses.some(bus => {
    const down = (sign.y - bus.y) * scale;
    return Math.abs(bus.x - sign.x) * scale < BUS_REACH_DP.side && down > -BUS_REACH_DP.up && down < BUS_REACH_DP.down;
  });
}

/** The stops of a trip as signs along the road. */
export function SceneSigns({ camera, view, look, signs, buses, onPress }: {
  camera: SceneCamera;
  view: SceneView | null;
  look: SceneLook;
  signs: SceneSign[];
  buses: ScenePoint[];
  /** Set where signs should also answer to the keyboard and screen readers. */
  onPress?: (sign: SceneSign) => void;
}) {
  const { localizedStopName } = useI18n();
  const scale = view?.scale ?? 1;
  // The buses move every second and the signs stay: only one that a bus comes to is drawn again.
  const latest = useRef(onPress);
  useEffect(() => {
    latest.current = onPress;
  });
  const press = useCallback((sign: SceneSign) => latest.current?.(sign), []);
  return signsInView(signs, view).map(sign => (
    <Sign
      key={sign.id}
      camera={camera}
      look={look}
      sign={sign}
      name={localizedStopName(sign.stop)}
      busHere={busAt(sign, buses, scale)}
      onPress={onPress ? press : undefined}
    />
  ));
}

/** The sign under a finger: its foot and its plate both count. */
export function signAt(signs: SceneSign[], point: ScenePoint, metresPerDp: number) {
  let best = TAP_REACH_DP * metresPerDp;
  let hit: SceneSign | null = null;
  for (const sign of signs) {
    const plate = sign.y - PLATE_DP[sign.kind] * metresPerDp;
    const distance = Math.min(Math.hypot(sign.x - point.x, sign.y - point.y), Math.hypot(sign.x - point.x, plate - point.y));
    if (distance < best) {
      best = distance;
      hit = sign;
    }
  }
  return hit;
}
