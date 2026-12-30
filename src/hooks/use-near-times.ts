import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';

import { useI18n } from '@/hooks/use-i18n';
import { arrivalsQuery, glancePlanQuery, planQuery, RESTS_AFTER_REFUSAL } from '@/transit/data';
import { useFavoriteDepartures } from '@/transit/hooks';
import { KOJORI_TRIP_IDS, readyKojoriTrips } from '@/transit/legacy';
import { boardingKey, transitTime, type Favorite } from '@/transit/model';
import { askedStopId, boardOrder, canCatch, hasAnswered, nextInTime, nextOf, plannedAndSeen, rowTime, type BoardRow, type RowTime } from '@/transit/near-board';
import { rideSource } from '@/transit/nearby-ride';
import { riderDeparture } from '@/transit/rider-departure';
import { boardingOf } from '@/transit/network';
import { riderCountdown } from '@/transit/our-times';
import { useOneRowPerBus } from '@/transit/use-one-row-per-bus';

/** Around a big square there are more stops than TTC should be asked about at once; the nearest come first. */
const MOST_STOPS = 8;
/** Timetables are asked for the rows the rider sees first, and for those they look for by number; each is 15 KB to load. */
const FIRST_ROWS = 12;
const MOST_PLANS = 24;

const NONE: ReadonlySet<string> = new Set();

/** The ready trip a row of 380 and 316 stands for, boarded where the row says. */
export function kojoriTripOf(row: Pick<BoardRow, 'kojori' | 'stop'>): Favorite | undefined {
  return row.kojori ? readyKojoriTrips(row.kojori, row.stop.id)[row.kojori] : undefined;
}

/**
 * When the next bus of each row comes: from TTC for the city, from the timetable and the usual times inside the app
 * for 380 and 316. `onFoot` when the metres of the rows are the rider's own way to the stop; `typed` the number they look for in the list;
 * `browsing` for "Buses nearby", where lists are left and come back to without a trip.
 */
export function useNearTimes(rows: BoardRow[], now: number, { active, onFoot, typed = '', browsing = false }: { active: boolean; onFoot: boolean; typed?: string; browsing?: boolean }) {
  const { ttcLocale } = useI18n();
  const lines = rows.filter(row => !row.kojori);
  const city = [...lines].sort((a, b) => a.meters - b.meters)
    .filter((row, index, all) => all.findIndex(other => askedStopId(other) === askedStopId(row)) === index)
    .slice(0, MOST_STOPS);
  const answers = useQueries({
    queries: city.map(row => ({ ...arrivalsQuery(boardingOf(row.ways[0]!, row.stop, ttcLocale), ttcLocale, active), ...(browsing ? RESTS_AFTER_REFUSAL : null) })),
  });
  const told = new Map(city.map((row, index) => {
    const { data, dataUpdatedAt } = answers[index]!;
    // Minutes this old would be a guess.
    return [askedStopId(row), data && now - dataUpdatedAt < 90_000 ? { arrivals: data, at: dataUpdatedAt } : undefined] as const;
  }));

  // TTC mostly lists the buses it sees. What is planned before them stands in the timetable of each line.
  const asSeen = new Map(lines.map(row => [row, nextInTime(row, told.get(askedStopId(row)), now, onFoot)]));
  const seen = (row: BoardRow) => asSeen.get(row);
  const looked = typed ? lines.filter(row => row.ways[0]!.route.shortName.includes(typed)) : boardOrder(lines, seen);
  // Nothing more is asked while TTC does not even answer that.
  const first = [...told.values()].some(Boolean) ? looked.slice(0, FIRST_ROWS).map(({ key }) => key) : [];
  const boardings = lines.map(row => boardingOf(row.ways[0]!, row.stop, ttcLocale));
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(NONE);
  if (active && (allowed.size < MOST_PLANS || typed) && first.some(key => !allowed.has(key))) setAllowed(new Set([...allowed, ...first]));
  const plans = useQueries({ queries: boardings.map((boarding, index) => (browsing ? glancePlanQuery : planQuery)(boarding, active && allowed.has(lines[index]!.key))) });
  const plansPending = plans.some(({ isFetching }) => isFetching);
  const plannedAt = Math.max(0, ...plans.map(({ dataUpdatedAt }) => dataUpdatedAt));
  // The rows are put in order again once, when all of them are there, and not for each.
  const [plansAt, setPlansAt] = useState(0);
  if (!plansPending && plansAt !== plannedAt) setPlansAt(plannedAt);
  const departures = useOneRowPerBus(
    plans.flatMap(({ data }, index) => data ? plannedAndSeen(boardings[index]!, data, told.get(askedStopId(lines[index]!)), now) : []), active,
  ).rows;

  const toKojori = rows.find(row => row.kojori === 'toKojori'), toTbilisi = rows.find(row => row.kojori === 'toTbilisi');
  const kojori = {
    [KOJORI_TRIP_IDS.toKojori]: useFavoriteDepartures(toKojori && kojoriTripOf(toKojori), active, now, { places: false, glance: browsing }),
    [KOJORI_TRIP_IDS.toTbilisi]: useFavoriteDepartures(toTbilisi && kojoriTripOf(toTbilisi), active, now, { places: false, glance: browsing }),
  };

  function timeNow(row: BoardRow): RowTime | null | undefined {
    if (!row.kojori) {
      const index = lines.indexOf(row);
      if (!plans[index]?.data) return seen(row);
      const mine = boardingKey(boardings[index]!);
      return nextOf(row, departures.filter(({ boarding }) => boardingKey(boarding) === mine), now, onFoot);
    }
    for (const dep of kojori[KOJORI_TRIP_IDS[row.kojori]]!.rows) {
      const minutes = riderCountdown(dep, now).from;
      if (onFoot && !canCatch(minutes, row.meters)) continue;
      // Nobody knows when one leaves that is late in leaving, so there is nothing to count down to.
      const source = rideSource(riderDeparture(dep, now));
      if (dep.notLeft) return { minutes, live: false, source, clock: transitTime(dep.notLeft.here ? dep.notLeft.leavesAt : dep.window.from) };
      const live = source === 'live' || source === 'forecast';
      const time = rowTime((dep.window.from - now) / 60_000, live, now);
      return { ...time, minutes, source };
    }
    return null;
  }
  // Worked out once: putting the rows in order asks for each of them many times over.
  const times = new Map(rows.map(row => [row.key, timeNow(row)]));

  /** Whether TTC, asked about a row, has left it without a time. Not before its first answer, nor for a stop it was not asked about. */
  function unknown(row: BoardRow) {
    if (times.get(row.key)) return false;
    if (row.kojori) return true;
    return hasAnswered(answers[city.findIndex(other => askedStopId(other) === askedStopId(row))], plans[lines.indexOf(row)]);
  }

  return {
    /** Each time is told together with where it comes from. */
    browsing,
    now,
    timeOf: (row: BoardRow) => times.get(row.key),
    unknown,
    /** Changes when TTC has said something new: the moment to put the rows in order again. */
    toldAt: Math.max(0, plansAt, ...answers.map(({ dataUpdatedAt }) => dataUpdatedAt)),
    /** TTC was asked and has not said a word yet. */
    waiting: active && answers.length > 0 && answers.every(({ data }) => data === undefined),
  };
}
