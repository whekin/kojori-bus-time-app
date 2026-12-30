import { useMemo, useState } from 'react';

import { useI18n } from '@/hooks/use-i18n';
import { useTripRoutes, useTripVehicles } from '@/hooks/use-trip-map';
import type { CityLine, CityVehicle } from '@/scene/city-scene';
import { skippedBetween } from '@/transit/detours';
import type { Favorite } from '@/transit/model';
import type { BoardRow, RowTime } from '@/transit/near-board';
import { boardingOf } from '@/transit/network';

/** Three lines are enough to see the place live; each costs TTC two questions and one more every few seconds. */
const MOST_LINES = 3;
/** A bus farther off than this is out of the picture. */
const SOON_MIN = 7;
const STOPS_AWAY = 6;
const REFRESH_MS = 10_000;

/** The buses that are about to come to the stops around the rider, to be seen on the map. */
export function useNearBuses(rows: BoardRow[], timeOf: (row: BoardRow) => RowTime | null | undefined, toldAt: number, active: boolean, rests = false) {
  const { ttcLocale } = useI18n();
  // Chosen anew only when TTC has told something: the lines must not come and go with every tick of the clock.
  const [chosen, setChosen] = useState<{ toldAt: number; rows: BoardRow[] }>({ toldAt: 0, rows: [] });
  if (toldAt !== chosen.toldAt) {
    const coming = rows.flatMap(row => {
      const time = timeOf(row);
      return time?.live && time.minutes <= SOON_MIN ? [{ row, minutes: time.minutes }] : [];
    }).sort((a, b) => a.minutes - b.minutes)
      .filter(({ row }, index, all) => all.findIndex(other => other.row.ways[0]!.route.id === row.ways[0]!.route.id) === index)
      .slice(0, MOST_LINES).map(({ row }) => row);
    const same = coming.length === chosen.rows.length && coming.every((row, index) => row.key === chosen.rows[index]!.key);
    setChosen({ toldAt, rows: same ? chosen.rows : coming });
  }
  const { rows: near } = chosen;
  const trip = useMemo((): Favorite | undefined => near.length ? {
    id: 'near', title: '', boardings: near.map(({ ways, stop }) => boardingOf(ways[0]!, stop, ttcLocale)),
  } : undefined, [near, ttcLocale]);
  const routes = useTripRoutes(trip, active, { rests });
  const { vehicles } = useTripVehicles(trip, routes, active, { refreshMs: REFRESH_MS, rests });
  const line = useMemo((): CityLine | null => trip ? { trip, routes } : null, [routes, trip]);
  const buses = near.flatMap(({ key, stop, ways }): CityVehicle[] => {
    const order = ways[0]!.stops.map(({ id }) => id);
    const mine = order.indexOf(stop.id);
    const next = vehicles.filter(vehicle => vehicle.route.key === key)
      .map(vehicle => {
        const heading = order.indexOf(vehicle.nextStopId);
        return { vehicle, away: mine - heading - skippedBetween(ways[0]!.key, ways[0]!.stops, heading, mine, Date.now()).stops };
      })
      .filter(({ vehicle, away }) => order.includes(vehicle.nextStopId) && away >= 0 && away <= STOPS_AWAY)
      .sort((a, b) => a.away - b.away)[0];
    return next ? [{ key: next.vehicle.key, line: ways[0]!.route.shortName, routeKey: key, fix: next.vehicle.fix }] : [];
  });
  return { line, buses };
}
