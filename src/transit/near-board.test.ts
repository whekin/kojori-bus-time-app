// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';
import type { ArrivalTime, SchedulePeriod } from '@/services/ttc';

import { setDrivenAgain } from './detours';
import { readyKojoriTrips } from './legacy';
import type { Favorite, TransitRoute } from './model';
import {
  AROUND_STOP_M, askedStopId, boardNearest, boardOrder, canCatch, directTo, leavesMoreThan, leavingAround, leavingFrom, leftOutAt, linesTo, nextInTime, nextOf, plannedAndSeen, walkMinutes,
  type BoardRow,
} from './near-board';
import { boardingOf, readNetwork, type NetworkFile } from './network';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const at = (latitude: number, longitude: number) => ({ latitude, longitude });
const RUSTAVELI = at(41.7037, 44.7897);
const KOJORI = at(41.6615, 44.7008);
const LIBERTY = at(41.6934, 44.8015);
const PARIS = at(48.8566, 2.3522);
const AIRPORT = at(41.6727, 44.9478);
const numbers = (rows: BoardRow[]) => rows.map(({ ways }) => ways.map(({ route }) => route.shortName).join('+'));

describe('the network inside the app', () => {
  it('has the whole city, each way with stops that exist', () => {
    expect(network.stops.length).toBeGreaterThan(2_000);
    expect(network.ways.length).toBeGreaterThan(400);
    expect(network.ways.every(({ stops }) => stops.length > 1 && stops.every(Boolean))).toBe(true);
    // Every line of the list can be picked without TTC.
    expect((catalog.routes as TransitRoute[]).filter(({ id }) => !network.waysOf(id).length).map(({ shortName }) => shortName)).toEqual([]);
  });

  it('starts 380 and 316 to Kojori where they really start', () => {
    expect(network.waysOf('1:R97505').find(({ patternSuffix }) => patternSuffix === '0:01')?.stops[0]?.id).toBe('1:2994');
    expect(network.waysOf('1:R98445').find(({ patternSuffix }) => patternSuffix === '1:01')?.stops[0]?.id).toBe('1:2994');
  });
});

describe('everything that leaves from one stop', () => {
  const lines = (stopId: string) => leavingFrom(network, stopId)!.rows.flatMap(({ ways }) => ways.map(({ route }) => route.shortName)).sort();

  it('has each side of the road in Shindisi by itself, with where the lines go', () => {
    const { rows, leftOut } = leavingFrom(network, '1:3645')!;
    expect(lines('1:3645')).toEqual(['316', '324', '374', '380', '382']);
    expect(numbers(rows)).toContain('380+316');
    expect(rows.every(({ ways }) => ways.every(({ headsign }) => headsign.en === 'Baratashvili St'))).toBe(true);
    expect(leftOut).toEqual([]);
    expect(lines('1:3084')).toEqual(['316', '374', '380', '382']);
    expect(leavingFrom(network, '1:3084')!.rows.some(({ ways }) => ways.some(({ headsign }) => headsign.en === 'Baratashvili St'))).toBe(false);
  });

  it('has at every stop exactly the lines that go on from it, each once and from nowhere else', () => {
    for (const stop of network.stops) {
      const { rows, leftOut } = leavingFrom(network, stop.id)!;
      const listed = [...rows.flatMap(({ ways }) => ways), ...leftOut].map(({ key }) => key);
      const goOn = network.ways.filter(({ stops }) => stops.slice(0, -1).includes(stop)).map(({ key }) => key);
      expect(listed.sort()).toEqual(goOn.sort());
      expect(rows.every(row => row.stop === stop && row.meters === 0)).toBe(true);
    }
  });

  it('keeps a line that has less than 700 m left, and nothing where a line ends', () => {
    const way = network.ways.find(({ route, patternSuffix }) => route.shortName === '324' && patternSuffix === '1:01')!;
    const [before, end] = way.stops.slice(-2);
    expect(lines(before!.id)).toContain('324');
    expect(leavingFrom(network, end!.id)!.rows.some(({ ways }) => ways.includes(way))).toBe(false);
  });

  it('tells apart what does not come at present, and knows nothing of a stop of its own', () => {
    const { rows, leftOut } = leavingFrom(network, '1:4576')!;
    expect(rows.some(({ ways }) => ways.some(({ key }) => key === '1:R97505/1:01'))).toBe(false);
    expect(leftOut.map(({ key }) => key)).toContain('1:R97505/1:01');
    expect(leavingFrom(network, 'nowhere')).toBeNull();
  });

  it('is offered only where it adds something to the trip', () => {
    const from = (stopId: string) => leavesMoreThan(leavingFrom(network, stopId)!, readyKojoriTrips('toTbilisi', stopId).toTbilisi);
    expect(from('1:3645')).toBe(true);
    expect(from('1:3078')).toBe(false);
    // The trip has one of the two there.
    const both = readyKojoriTrips('toTbilisi', '1:3078').toTbilisi;
    const one: Favorite = { ...both, boardings: both.boardings.filter(({ route }) => route.shortName === '380') };
    expect(leavesMoreThan(leavingFrom(network, '1:3078')!, one)).toBe(true);
  });
});

describe('what leaves around the rider', () => {
  it('lists each line and way once, from its nearest stop', () => {
    const rows = leavingAround(network, RUSTAVELI);
    expect(rows.length).toBeGreaterThan(20);
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length);
    expect(numbers(rows)).toContain('326');
    const row = rows.find(({ ways }) => ways[0]!.route.shortName === '326')!;
    for (const stop of row.ways[0]!.stops.slice(0, -1)) {
      expect(row.meters).toBeLessThanOrEqual(Math.hypot((stop.lat - RUSTAVELI.latitude) * 111_000, (stop.lon - RUSTAVELI.longitude) * 83_000) * 1.02);
    }
  });

  it('puts 380 and 316 into one row in Kojori, and only the way that leads out of it', () => {
    const rows = leavingAround(network, KOJORI);
    expect(numbers(rows)).toEqual(['380+316']);
    expect(rows[0]!.kojori).toBe('toTbilisi');
  });

  it('puts them into one row in Tbilisi too, only the way to Kojori', () => {
    const kojori = leavingAround(network, LIBERTY).filter(row => row.kojori);
    expect(numbers(kojori)).toEqual(['380+316']);
    expect(kojori[0]!.kojori).toBe('toKojori');
  });

  it('asks about the bridge stop under the name TTC knows', () => {
    const [row] = leavingAround(network, at(41.69762, 44.80911), 60).filter(({ kojori }) => kojori);
    expect(row!.stop.id).toBe('1:2994');
    expect(askedStopId(row!)).toBe('1:3932');
  });

  it('does not send one to another part of town when there is a stop at hand', () => {
    const rows = leavingAround(network, at(41.6681, 44.965));
    expect(numbers(rows)).toEqual(['337']);
  });

  it('finds nothing outside the city', () => {
    expect(leavingAround(network, PARIS)).toEqual([]);
  });

  it('makes a trip like one made with TTC', () => {
    const row = leavingAround(network, RUSTAVELI).find(({ ways }) => ways[0]!.route.shortName === '326')!;
    const boarding = boardingOf(row.ways[0]!, row.stop, 'en');
    expect(boarding.route.longName).toBeTruthy();
    expect(boarding.pattern.headsign).toBeTruthy();
    expect(boarding.pattern.lastStop?.id).toBe(row.ways[0]!.stops.at(-1)!.id);
    expect(typeof boarding.stop.lat).toBe('number');
  });
});

describe('the time on a row', () => {
  const row = { ...leavingAround(network, RUSTAVELI).find(({ ways }) => ways[0]!.route.shortName === '326')!, meters: 390 };
  const { route, patternSuffix } = row.ways[0]!;
  const arrival = (minutes: number, extra: Partial<ArrivalTime> = {}): ArrivalTime => ({
    shortName: route.shortName, color: '', headsign: '', patternSuffix, vehicleMode: 'BUS', realtime: true,
    realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: minutes, ...extra,
  });
  const NOW = 1_000_000;

  it('is never one that cannot be reached on foot', () => {
    expect(walkMinutes(row.meters)).toBe(6);
    expect(nextInTime(row, { arrivals: [arrival(2), arrival(9)], at: NOW }, NOW)).toEqual({ minutes: 9, live: true });
    expect(nextInTime(row, { arrivals: [arrival(2)], at: NOW }, NOW)).toBeNull();
    expect(nextInTime(row, { arrivals: [arrival(2)], at: NOW }, NOW, false)).toEqual({ minutes: 2, live: true });
    expect(canCatch(0, 40)).toBe(true);
    expect(canCatch(0, 200)).toBe(false);
    // "2 min on foot" and "now" do not go together.
    expect(canCatch(0.9, 105)).toBe(false);
    expect(canCatch(2, 105)).toBe(true);
  });

  it('counts on from when TTC said it', () => {
    expect(nextInTime(row, { arrivals: [arrival(9)], at: NOW }, NOW + 120_000)?.minutes).toBe(7);
  });

  it('is of the same line, way and kind', () => {
    expect(nextInTime(row, { arrivals: [arrival(9, { patternSuffix: 'x' }), arrival(9, { shortName: '1' }), arrival(9, { vehicleMode: 'SUBWAY' })], at: NOW }, NOW)).toBeNull();
    expect(nextInTime(row, undefined, NOW)).toBeUndefined();
  });

  it('has what is planned before the bus TTC sees, as the card behind the row', () => {
    const boarding = boardingOf(row.ways[0]!, row.stop, 'en');
    const NOW = Date.parse('2026-12-26T14:16:00+04:00');
    const plan = [{
      fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: ['2026-12-26'],
      stops: [{ id: row.stop.id, name: '', position: 1, arrivalTimes: '14:18,14:30,14:50,17:00' }],
    }] as unknown as SchedulePeriod[];
    // The 14:50 is seen 34 min away: the 14:30 comes before it, and nobody can walk to the 14:18.
    const told = { arrivals: [arrival(34, { scheduledArrivalMinutes: 34 })], at: NOW };
    expect(nextOf(row, plannedAndSeen(boarding, plan, told, NOW), NOW)).toEqual({ minutes: 14, live: false });
    // Once the 14:30 is seen itself, that counts.
    const seen = { arrivals: [arrival(19, { scheduledArrivalMinutes: 14 })], at: NOW };
    expect(nextOf(row, plannedAndSeen(boarding, plan, seen, NOW), NOW)).toEqual({ minutes: 19, live: true });
    // The late time of day is told by the clock.
    const later = NOW + 60 * 60_000;
    expect(nextOf(row, plannedAndSeen(boarding, plan, undefined, later), later)).toEqual({ minutes: 104, live: false, clock: '17:00' });
  });

  it('says when it is only planned', () => {
    expect(nextInTime(row, { arrivals: [arrival(0, { realtime: false, scheduledArrivalMinutes: 12 })], at: NOW }, NOW)).toEqual({ minutes: 12, live: false });
  });

  it('orders the board: Kojori, then by time, then the rest by number', () => {
    const rows = leavingAround(network, LIBERTY);
    const quiet = boardOrder(rows, () => null);
    expect(quiet[0]!.kojori).toBe('toKojori');
    const [last, first] = [quiet.at(-1)!, quiet[3]!];
    const timed = boardOrder(rows, item => item === last ? { minutes: 1, live: true } : item === first ? { minutes: 4, live: true } : null);
    expect(timed.slice(1, 3)).toEqual([last, first]);
    expect(timed.length).toBe(rows.length);
  });
});

describe('the way to a place', () => {
  it('goes from right here when something does', () => {
    const { near, rows } = directTo(network, RUSTAVELI, AIRPORT, 1_200);
    expect(near).toBe(true);
    expect(numbers(rows)).toContain('337');
    expect(new Set(rows.map(({ ways }) => ways[0]!.route.id)).size).toBe(rows.length);
    for (const { ways, stop, off } of rows) expect(ways[0]!.stops.indexOf(off)).toBeGreaterThan(ways[0]!.stops.indexOf(stop));
  });

  it('or from a stop farther away', () => {
    const { near, rows } = directTo(network, RUSTAVELI, KOJORI, 900);
    expect(near).toBe(false);
    expect(numbers(rows)[0]).toBe('380+316');
    expect(rows[0]!.meters).toBeGreaterThan(700);
  });

  it('is told for somebody who has not said where they are, each line once', () => {
    const rows = linesTo(network, at(41.6876, 44.8086), 520);
    expect(rows[0]!.way.route.mode).toBe('GONDOLA');
    expect(new Set(rows.map(({ way }) => way.route.id)).size).toBe(rows.length);
  });
});

describe('stops the 380 leaves out in Kojori, see detours.ts', () => {
  const left = ['1:4576', '1:4185', '1:4580', '1:3679', '1:3680', '1:3467', '1:4579', '1:4184', '1:4183'];
  const stop = (id: string) => network.stopById.get(id)!;
  const toTbilisi = network.waysOf('1:R97505').find(({ patternSuffix }) => patternSuffix === '1:01')!;

  it('sends nobody there who stands beside one', () => {
    for (const id of left) {
      const { lat, lon } = stop(id);
      const rows = leavingAround(network, at(lat, lon));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some(row => left.includes(row.stop.id))).toBe(false);
      expect(left).not.toContain(boardNearest(network, toTbilisi, at(lat, lon))!.stop.id);
    }
    // From stop 5 it is the one where the bus turns off, 180 m away.
    const { lat, lon } = stop('1:4576');
    expect(boardNearest(network, toTbilisi, at(lat, lon))!.stop.id).toBe('1:3539');
  });
  it('says so at the stop itself, where nothing else leaves', () => {
    const { lat, lon } = stop('1:4576');
    expect(leavingAround(network, at(lat, lon), AROUND_STOP_M)).toEqual([]);
    expect(leftOutAt(network, stop('1:4576')).map(({ key }) => key)).toEqual(['1:R97505/1:01']);
    expect(leftOutAt(network, stop('1:3078'))).toEqual([]);
  });
  it('lets nobody get off there, and does not count its stops', () => {
    const { lat, lon } = stop('1:3680');
    const rows = directTo(network, LIBERTY, at(lat, lon), 600).rows;
    expect(rows.some(row => left.includes(row.off.id))).toBe(false);
    const ride = directTo(network, at(41.6514, 44.6957), LIBERTY, 520).rows.find(row => row.ways.some(({ route }) => route.shortName === '380'))!;
    const { ways, stop: from, off, stopsBetween } = ride;
    const ids = ways[0]!.stops.map(({ id }) => id);
    expect(stopsBetween).toBe(ids.indexOf(off.id) - ids.indexOf(from.id) - (ids.indexOf(from.id) < ids.indexOf('1:4576') ? left.length : 0));
  });
  it('has them back once buses drive there', () => {
    setDrivenAgain({ 'kojori-loop': { at: Date.now(), past: 0 } });
    const { lat, lon } = stop('1:4576');
    expect(leavingAround(network, at(lat, lon), AROUND_STOP_M).map(row => row.stop.id)).toEqual(['1:4576']);
    setDrivenAgain({});
  });
});
