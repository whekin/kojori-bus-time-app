import { BAKED_POLYLINES, BAKED_SCHEDULES, BAKED_STOPS } from '@/assets/ttc-baked';
import { decodeGooglePolyline, ROUTES, type BusLine } from '@/services/ttc';
import { timetableMinutes } from '@/transit/model';

import { layLine, type SimLine } from './simulation';

type Direction = 'toKojori' | 'toTbilisi';
type LineName = `${BusLine}_${Direction}`;
export const KOJORI_LINES: LineName[] = ['316_toKojori', '316_toTbilisi', '380_toKojori', '380_toTbilisi'];

const EVERY: Record<BusLine, number> = { 380: 20, 316: 30 };
/** What a visitor waits for first, at the stops the demo opens with: Kojori Center, and the flower market on the way back. */
const FIRST: Record<LineName, { stopId: string; inMinutes: number }> = {
  '380_toTbilisi': { stopId: '1:3078', inMinutes: 4 },
  '316_toTbilisi': { stopId: '1:3078', inMinutes: 13 },
  '380_toKojori': { stopId: '1:3932', inMinutes: 6 },
  '316_toKojori': { stopId: '1:3932', inMinutes: 17 },
};

/** Minutes from the first stop to each one, by a real trip in the middle of the day. */
function drive(name: LineName) {
  const { stops } = BAKED_SCHEDULES[name][0];
  const at = stops.map(({ arrivalTimes }) => {
    const times = arrivalTimes.split(',');
    return timetableMinutes(times[Math.floor(times.length / 2)])!;
  });
  return at.map(minute => minute - at[0]!);
}

/** 380 and 316 on their real roads, with the minutes their real timetable gives them from stop to stop. */
export function layKojoriLine(name: LineName, openedAt: number): SimLine {
  const [number, direction] = name.split('_') as [BusLine, Direction];
  const listed = BAKED_STOPS[name] as unknown as { stop: { id: string; name: string; lat: number; lon: number } }[];
  return layLine({
    routeId: ROUTES[number].id,
    patternSuffix: ROUTES[number][direction],
    shortName: number,
    color: '00B38B',
    mode: 'BUS',
    headsign: direction === 'toKojori' ? 'Kojori' : 'Tbilisi',
    stops: listed.map(({ stop }) => stop),
    points: decodeGooglePolyline(BAKED_POLYLINES[name]!),
    minutes: drive(name),
    every: EVERY[number],
    first: FIRST[name],
    openedAt,
  });
}
