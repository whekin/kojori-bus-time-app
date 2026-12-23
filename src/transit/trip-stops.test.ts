// @ts-expect-error Bun supplies this module at test runtime; the app does not bundle test types.
import { expect, test } from 'bun:test';

import { BAKED_STOPS } from '@/assets/ttc-baked';
import type { StopInfo } from '@/services/ttc';
import { nearbyFavorite, tripStopId, type Boarding, type Favorite } from './model';
import { tripTowards } from './start-hints';

import { stopLine, tripFrom, tripFromStart } from './trip-stops';

const stop = (id: string, lat: number | undefined = 41.7): StopInfo => ({ id, label: id, lat, lon: 44.8 });
const boarding = (route: string, at: StopInfo): Boarding => ({
  route: { id: route, shortName: route, longName: '', mode: 'BUS' },
  pattern: { patternSuffix: '0:01', headsign: 'There' },
  stop: at,
} as Boarding);
const trip = { id: 'trip', title: 'Trip', boardings: [boarding('1', stop('a')), boarding('2', stop('a'))] } as Favorite;

test('steps along the first route that calls at the stop, once per stop', () => {
  const lines = [[stop('a'), stop('b'), stop('a'), stop('c')], [stop('a'), stop('d')]];
  expect(stopLine(lines, 'a').map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  expect(stopLine(lines, 'd').map(({ id }) => id)).toEqual(['a', 'd']);
  expect(stopLine([undefined, lines[1]], 'b')).toEqual([]);
});

test('leaves out stops nobody can find on a map', () => {
  expect(stopLine([[stop('a'), { id: 'x', label: 'x' }, stop('b')]], 'a').map(({ id }) => id)).toEqual(['a', 'b']);
});

test('boards a trip at any stop its routes call at, without changing the trip', () => {
  const lines = [[stop('a'), stop('b')], [stop('a'), stop('d')]];
  expect(tripFrom(trip, lines, stop('a'))).toEqual({ ...trip, stopId: 'a' });
  const there = tripFrom(trip, lines, stop('d'))!;
  expect(there.stopId).toBe('d');
  expect(there.boardings.filter(({ stop: at }) => at.id === 'd').map(({ route }) => route.id)).toEqual(['2']);
  expect(trip.boardings).toHaveLength(2);
  expect(tripFrom(trip, lines, stop('z'))).toBeNull();
});

/** Saved at these stops, and boarded at the last of them. */
const savedAt = (...stops: StopInfo[]) =>
  ({ id: 'trip', title: '', boardings: stops.map(at => boarding('1', at)), stopId: stops.at(-1)!.id }) as Favorite;

/** Where a trip is boarded when it opens at its start. Its way back has lines nobody knows. */
const startStopId = (trip: Favorite, back: Favorite | undefined, lines: (StopInfo[] | undefined)[]) =>
  tripStopId(tripFromStart(trip, back, of => (of === trip ? lines : [])));

const line = (key: keyof typeof BAKED_STOPS): StopInfo[] =>
  BAKED_STOPS[key].map(({ stop: { id, name, lat, lon } }) => ({ id, label: name, lat, lon }));
const toKojori = [line('380_toKojori'), line('316_toKojori')];
const toTbilisi = [line('380_toTbilisi'), line('316_toTbilisi')];
const kojori = (lines: StopInfo[][]) => lines.flat().filter(({ label }) => label.startsWith('Kojori'));
const city = (lines: StopInfo[][]) => lines.flat().filter(({ lat }) => lat! > 41.685);
const bridge: StopInfo = { id: '1:2994', label: 'Elene Akhvlediani Street', lat: 41.697618, lon: 44.809107 };
const center = kojori(toTbilisi).find(({ id }) => id === '1:3078')!;

test('turns a trip around at the far end of the way back', () => {
  // Stops along 13 km, 3.3 km for each step, and the way back past the same places.
  const at = (name: string, step: number) => stop(name, 41.7 + step * 0.03);
  const [home, work] = [at('home', 0), at('work', 4)];
  const back = [4, 3, 1.2, 0.9, 0.6, 0].map(step => at(`back${step}`, step));
  const [byWork, , onTheWay, nearHome, nextDoor, byHome] = back;
  const turned = (there: StopInfo, ...saved: StopInfo[]) => startStopId(savedAt(...saved), savedAt(there), [back]);

  expect(turned(home, byWork, byHome)).toBe(byWork.id);
  expect(turned(home, byWork, nearHome)).toBe(byWork.id);
  // A stop of the rider's own on the way stays theirs.
  expect(turned(home, byWork, onTheWay)).toBe(onTheWay.id);
  // With nowhere else to board, the only stop stays.
  expect(turned(home, byHome)).toBe(byHome.id);
  // Boarded at the wrong end both ways: one turn puts it right.
  expect(turned(work, byWork, byHome)).toBe(byWork.id);
  // Two stops of one place are no ends of a trip.
  expect(turned(home, nextDoor, byHome)).toBe(byHome.id);
  // Nobody has said yet how the bus goes.
  expect(startStopId(savedAt(byWork, byHome), savedAt(home), [undefined])).toBe(byHome.id);
  // A trip without a way back ends where its bus does.
  expect(startStopId(savedAt(byWork, byHome), undefined, [back])).toBe(byWork.id);
  // Two buses that go round the other way each end at the other's start: that says nothing.
  expect(startStopId(savedAt(byWork, byHome), undefined, [back, [...back].reverse()])).toBe(byHome.id);
});

test('turns around between Kojori and Tbilisi, whichever stops were looked up', () => {
  let checked = 0;
  const wrong: string[] = [];
  function check(back: Favorite, trip: Favorite, lines: StopInfo[][], expected: StopInfo) {
    checked += 1;
    if (startStopId(back, trip, lines) !== expected.id) wrong.push(`${trip.stopId}, back at ${back.stopId}`);
  }
  for (const there of kojori(toTbilisi)) {
    for (const looked of kojori(toKojori)) check(savedAt(bridge, looked), savedAt(there), toKojori, bridge);
    for (const own of city(toKojori)) check(savedAt(bridge, own), savedAt(there), toKojori, own);
  }
  for (const there of [bridge, ...city(toKojori)]) {
    for (const looked of city(toTbilisi)) check(savedAt(center, looked), savedAt(there), toTbilisi, center);
    for (const own of kojori(toTbilisi)) check(savedAt(center, own), savedAt(there), toTbilisi, own);
  }
  // Also while the trip to Kojori is itself boarded in Kojori.
  for (const looked of kojori(toKojori)) {
    for (const own of kojori(toTbilisi)) check(savedAt(center, own), savedAt(bridge, looked), toTbilisi, own);
  }
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(2_000);
});

test('knows by the place of the rider which way they go and where they board, whichever stops were looked up', () => {
  const NOW = 1_800_000_000_000;
  let checked = 0;
  const wrong: string[] = [];
  for (const looked of kojori(toKojori)) {
    for (const lookedBack of city(toTbilisi)) {
      const there = { ...savedAt(bridge, looked), id: 'there' };
      const back = { ...savedAt(center, lookedBack), id: 'back' };
      const stopsOf = ({ id }: Favorite) => (id === 'there' ? toKojori : toTbilisi);
      const starts = [tripFromStart(there, back, stopsOf), tripFromStart(back, there, stopsOf)];
      for (const [rider, id, stopId] of [[center, 'back', center.id], [bridge, 'there', bridge.id]] as const) {
        checked += 1;
        const [latitude, longitude] = [rider.lat!, rider.lon!];
        const towards = tripTowards(starts, { latitude, longitude, accuracy: 30, timestamp: NOW }, NOW);
        const nearby = nearbyFavorite(starts, latitude, longitude);
        const opened = nearby.status === 'available' ? nearby.favorite : null;
        for (const trip of [towards, opened]) {
          if (trip?.id !== id || tripStopId(trip) !== stopId) wrong.push(`${looked.id}, ${lookedBack.id}: ${trip?.id}`);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(500);
});
