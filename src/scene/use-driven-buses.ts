import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { buildVehicleTrack, driveOn, type VehicleFix, type VehicleTrack } from '@/transit/vehicle-motion';

import { ground, sceneRoad, toScene, type RoadPoint, type SceneRouteKey } from './projection';
import { findOnRoad, standOn } from './road';

/** Buses are sent on in steps this long; on screen they drive steadily through them. */
export const DRIVE_MS = 1_000;
/** Further than this from the line, a bus is off its route and is drawn where it really is. */
const ON_ROUTE_M = 60;
/** Half a drawn bus at the usual zoom. Only what surrounds a bus needs this; the bus itself measures it on every frame. */
const REACH_M = 40;

export type SceneBusInput = { key: string; line: string; road: SceneRouteKey; fix: VehicleFix };
/** A live bus: where it is now, and how far along its road, or null when it has left it. */
export type DrivenBus = RoadPoint & { key: string; line: string; road: SceneRouteKey; metres: number | null };

const tracks = new Map<SceneRouteKey, VehicleTrack | null>();
function trackOf(road: SceneRouteKey) {
  let track = tracks.get(road);
  if (track === undefined) {
    track = buildVehicleTrack(sceneRoad(road).points, road.endsWith('toKojori') ? 'toKojori' : 'toTbilisi');
    tracks.set(road, track);
  }
  return track;
}

type Located = { fix: VehicleFix; metres: number; off: number };
/** Puts a new fix on the road. TTC gives the compass heading, or none while the bus stands. */
function locate(road: SceneRouteKey, fix: VehicleFix, near: number | null): Located {
  const { latitude, longitude } = fix.rawCoordinate;
  const heading = fix.heading == null ? null : compass(fix.heading);
  return { fix, ...findOnRoad(sceneRoad(road).road, ground(latitude, longitude), { heading, near }) };
}
const compass = (degrees: number) => ((90 - degrees) * Math.PI) / 180;

/** Places live buses on the painted road and drives them on along it between two fixes. */
export function useDrivenBuses(buses: SceneBusInput[], isActive: boolean): DrivenBus[] {
  const last = useRef(new Map<string, { at: Located; metres: number | null }>());
  const [driven, setDriven] = useState<DrivenBus[]>([]);

  const drive = useEffectEvent((seconds: number) => {
    const kept: typeof last.current = new Map();
    const next = buses.flatMap(({ key, line, road, fix }): DrivenBus[] => {
      const before = last.current.get(key);
      // A standing bus gives no heading and is drawn rolling on a little, maybe into the next bend: trust its last fix then.
      const near = (fix.heading == null ? null : before?.metres) ?? before?.at.metres ?? null;
      const at = before?.at.fix === fix ? before.at : locate(road, fix, near);
      const track = trackOf(road);
      if (at.off > ON_ROUTE_M || !track) {
        kept.set(key, { at, metres: null });
        const place = toScene(fix.rawCoordinate.latitude, fix.rawCoordinate.longitude);
        return place ? [{ ...place, key, line, road, metres: null, heading: compass(fix.heading ?? 90) }] : [];
      }
      const metres = driveOn({ ...fix, onRoute: true, routeMeters: at.metres }, track, before?.metres ?? null, seconds);
      kept.set(key, { at, metres });
      return [{ ...standOn(sceneRoad(road).road, metres, REACH_M), key, line, road, metres }];
    });
    last.current = kept;
    // Standing buses are not worth a new frame.
    setDriven(previous => (
      previous.length === next.length && next.every((bus, i) => {
        const shown = previous[i]!;
        return bus.key === shown.key && (bus.metres == null) === (shown.metres == null)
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
    if (!isActive) return;
    let then = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      // After a pause in the background the next fix decides, not a long guess.
      drive(Math.min(now - then, DRIVE_MS * 3) / 1000);
      then = now;
    }, DRIVE_MS);
    return () => clearInterval(timer);
  }, [isActive]);

  return driven;
}
