// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';
import type { ArrivalTime } from '@/services/ttc';

import type { TransitRoute } from './model';
import { isLeftOut, leavingAround, plannedByList } from './near-board';
import { rideAt, rideSource } from './nearby-ride';
import { boardingOf, readNetwork, type NetworkFile } from './network';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const numbers = ({ ways }: ReturnType<typeof rideAt>) => ways.map(({ route }) => route.shortName);

describe('a look at one line', () => {
  const stop = network.stopById.get('1:4564')!;
  const [row] = leavingAround(network, { latitude: stop.lat, longitude: stop.lon });

  it('offers 324 to Baratashvili in Tsavkisi, at the stop of the row', () => {
    expect(row!.ways[0]!.route.shortName).toBe('324');
    expect(row!.ways[0]!.headsign.en).toContain('Baratashvili');
    const ride = rideAt(network, row!.ways[0]!, row!.stop, 'en');
    expect(ride.ways).toEqual([row!.ways[0]!]);
    expect(ride.trip.stopId).toBe(row!.stop.id);
    expect(ride.trip.boardings.map(({ stop: at, pattern }) => [at.id, pattern.patternSuffix])).toEqual([[row!.stop.id, row!.ways[0]!.patternSuffix]]);
  });

  it('puts 380 and 316 together whichever was picked, only where both call', () => {
    const [kojori] = leavingAround(network, { latitude: 41.6615, longitude: 44.7008 });
    for (const way of kojori!.ways) expect(numbers(rideAt(network, way, kojori!.stop, 'en'))).toEqual(['380', '316']);
    const way380 = kojori!.ways.find(({ route }) => route.shortName === '380')!;
    const alone = way380.stops.slice(0, -1).find(at => !isLeftOut(way380, at) && !kojori!.ways.find(way => way !== way380)!.stops.includes(at));
    if (alone) expect(numbers(rideAt(network, way380, alone, 'en'))).toEqual(['380']);
    // A stop the 380 leaves out at present still opens, and says so there.
    const leftOut = way380.stops.find(at => isLeftOut(way380, at));
    if (leftOut) expect(numbers(rideAt(network, way380, leftOut, 'en')).length).toBeGreaterThan(0);
  });

  it('calls live only what is seen now', () => {
    const sources = { timetable: null, ttcLive: null, ourLive: null, typical: null };
    const dep = { live: true, basis: 'ttc_live' as const, notLeft: null, sources };
    expect(rideSource(dep)).toBe('live');
    expect(rideSource({ ...dep, sources: { ...sources, ttcMinutesAgo: 3 } })).toBe('previous');
    expect(rideSource({ ...dep, basis: 'ours_live' })).toBe('forecast');
    expect(rideSource({ ...dep, live: false, basis: 'typical' })).toBe('typical');
    expect(rideSource({ ...dep, live: false, basis: 'timetable' })).toBe('timetable');
    expect(rideSource({ ...dep, live: false, notLeft: { leavesAt: '13:00', here: false } })).toBe('waiting');
  });

  it('takes planned times from the list of the stop when the timetable did not come', () => {
    const way = row!.ways[0]!;
    const boarding = boardingOf(way, stop, 'en');
    const at = Date.parse('2026-12-30T13:34:20+04:00');
    const arrival: ArrivalTime = {
      shortName: '324', color: '', headsign: '', patternSuffix: way.patternSuffix, vehicleMode: 'BUS',
      realtime: false, realtimeArrivalMinutes: 25, scheduledArrivalMinutes: 25,
    };
    const list = [arrival, { ...arrival, realtime: true }, { ...arrival, shortName: '380' }, { ...arrival, patternSuffix: 'other' }];
    expect(plannedByList(boarding, list, at, at).map(({ epochMs, live }) => [epochMs, live])).toEqual([[Date.parse('2026-12-30T13:59:00+04:00'), false]]);
    // Two minutes later the answer is too old to count from, and a bus that was due is gone.
    expect(plannedByList(boarding, list, at, at + 120_000)).toEqual([]);
    expect(plannedByList(boarding, [{ ...arrival, scheduledArrivalMinutes: 0 }], at, at + 30_000)).toEqual([]);
  });
});
