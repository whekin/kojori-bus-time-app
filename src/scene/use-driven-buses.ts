import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { useOnScreen } from '@/hooks/use-on-screen';
import { driveOn, type VehicleFix } from '@/transit/vehicle-motion';

import { ground, toScene, type RoadPoint } from './projection';
import { facingOffRoad, findOnRoad, standOn, type Road } from './road';
import type { SceneView } from './scene-map';
import type { SceneRoute } from './scene-trip';

/** Buses are sent on in steps this long; on screen they drive steadily through them. */
export const DRIVE_MS = 1_000;
/** Further than this from the line, a bus is off its route and is drawn where it really is. */
const ON_ROUTE_M = 60;
/** Half a drawn bus at the usual zoom. Only what surrounds a bus needs this; the bus itself measures it on every frame. */
const REACH_M = 40;

export type SceneBusInput = { key: string; line: string; route: SceneRoute; fix: VehicleFix };
/** A live bus: where it is now, and how far along its road, or null when it has left it. */
export type DrivenBus = RoadPoint & { key: string; line: string; minibus: boolean; accent: number; road: Road | null; metres: number | null };

type Located = { fix: VehicleFix; road: Road | null; metres: number; off: number };
/** Puts a new fix on the road. TTC gives the compass heading, or none while the bus stands. */
function locate(road: Road | null, fix: VehicleFix, near: number | null): Located {
  if (!road) return { fix, road, metres: 0, off: Infinity };
  const { latitude, longitude } = fix.rawCoordinate;
  const heading = fix.heading == null ? null : compass(fix.heading);
  return { fix, road, ...findOnRoad(road, ground(latitude, longitude), { heading, near }) };
}
const compass = (degrees: number) => ((90 - degrees) * Math.PI) / 180;

/** The buses in view. The others would slide along on every frame with nobody to see it. */
export function busesInView(buses: DrivenBus[], view: SceneView | null): DrivenBus[] {
  if (!view) return [];
  const { left, top, right, bottom } = view.rect;
  return buses.filter(({ x, y }) => x > left && x < right && y > top && y < bottom);
}

/** Places live buses on the painted road and drives them on along it between two fixes. */
export function useDrivenBuses(buses: SceneBusInput[], isActive: boolean): DrivenBus[] {
  const driving = useOnScreen() && isActive;
  const last = useRef(new Map<string, { at: Located; metres: number | null; heading: number }>());
  const [driven, setDriven] = useState<DrivenBus[]>([]);

  const drive = useEffectEvent((seconds: number) => {
    const kept: typeof last.current = new Map();
    const next = buses.flatMap(({ key, line, route, fix }): DrivenBus[] => {
      const { accent, minibus, road, track } = route;
      // Metres along another line say nothing about this one.
      const known = last.current.get(key);
      const before = known?.at.road === road ? known : undefined;
      // A standing bus gives no heading and is drawn rolling on a little, maybe into the next bend: trust its last fix then.
      const near = (fix.heading == null ? null : before?.metres) ?? before?.at.metres ?? null;
      const at = before?.at.fix === fix ? before.at : locate(road, fix, near);
      if (at.off > ON_ROUTE_M || !road || !track) {
        const given = fix.heading == null ? null : compass(fix.heading);
        const heading = facingOffRoad(road, at.metres, { given, before: before?.heading });
        kept.set(key, { at, metres: null, heading });
        const place = toScene(fix.rawCoordinate.latitude, fix.rawCoordinate.longitude);
        return place ? [{ ...place, key, line, minibus, accent, road, metres: null, heading }] : [];
      }
      const metres = driveOn({ ...fix, onRoute: true, routeMeters: at.metres }, track, before?.metres ?? null, seconds);
      const place = standOn(road, metres, REACH_M);
      kept.set(key, { at, metres, heading: place.heading });
      return [{ ...place, key, line, minibus, accent, road, metres }];
    });
    last.current = kept;
    // Standing buses are not worth a new frame.
    setDriven(previous => (
      previous.length === next.length && next.every((bus, i) => {
        const shown = previous[i]!;
        return bus.key === shown.key && bus.road === shown.road && bus.accent === shown.accent && (bus.metres == null) === (shown.metres == null)
          && bus.heading === shown.heading && Math.hypot(bus.x - shown.x, bus.y - shown.y) < 0.5;
      })
        ? previous
        : next
    ));
  });

  // A new fix is picked up at once; it changes the speed, not the place.
  useEffect(() => {
    drive(0);
  }, [buses]);
  useEffect(() => {
    if (!driving) return;
    let then = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      // After a pause in the background the next fix decides, not a long guess.
      drive(Math.min(now - then, DRIVE_MS * 3) / 1000);
      then = now;
    }, DRIVE_MS);
    return () => clearInterval(timer);
  }, [driving]);

  return driven;
}
