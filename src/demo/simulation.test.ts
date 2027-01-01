// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from 'bun:test';

import { decodeGooglePolyline } from '@/services/ttc';
import { scheduledDepartures, type Boarding } from '@/transit/model';
import { distanceMeters } from '@/utils/route-progress';

import { KOJORI_LINES, layKojoriLine } from './kojori-lines';
import { demoLanguage, languageIn } from './session';
import { arrivalsAt, layLine, scheduleOf, smoothOffsets, vehiclesOf } from './simulation';

const MINUTE = 60_000;
/** By day, in the dead of night, over midnight, and long after the timetable in the app has run out. */
const MOMENTS = ['2026-12-31T13:06:20+04:00', '2026-12-31T03:14:50+04:00', '2027-01-04T23:58:59+04:00', '2031-07-06T04:30:00+04:00'].map(Date.parse);
const boardingAt = (line: ReturnType<typeof layKojoriLine>, stopId: string): Boarding => ({
  route: { id: line.routeId, shortName: line.shortName, longName: '', mode: 'BUS' } as Boarding['route'],
  pattern: { patternSuffix: line.patternSuffix, headsign: line.headsign },
  stop: { id: stopId, label: '' },
});

test('every stop stands by the road, one after another', () => {
  for (const name of KOJORI_LINES) {
    const { stops, metrics, meters, offsets } = layKojoriLine(name, MOMENTS[0]!);
    stops.forEach((stop, index) => {
      const at = metrics.points.reduce((best, point, i) => Math.abs(metrics.cumulativeMeters[i]! - meters[index]!) < Math.abs(metrics.cumulativeMeters[best]! - meters[index]!) ? i : best, 0);
      expect(distanceMeters(metrics.points[at]!, { latitude: stop.lat, longitude: stop.lon })).toBeLessThan(250);
      if (index) {
        expect(meters[index]!).toBeGreaterThanOrEqual(meters[index - 1]!);
        expect(offsets[index]!).toBeGreaterThan(offsets[index - 1]!);
      }
    });
    expect(meters.at(-1)! / metrics.totalMeters).toBeGreaterThan(0.95);
  }
});

test('there is always a bus a few minutes away, and the app finds it in the timetable', () => {
  for (const now of MOMENTS) {
    const line = layKojoriLine('380_toTbilisi', now);
    const [first] = arrivalsAt([line], '1:3078', now);
    expect(first!.realtime).toBe(true);
    expect(first!.scheduledArrivalMinutes).toBeGreaterThan(3);
    expect(first!.scheduledArrivalMinutes).toBeLessThanOrEqual(4);
    expect(first!.realtimeArrivalMinutes - first!.scheduledArrivalMinutes).toBeWithin(0, 1);

    const planned = scheduledDepartures(boardingAt(line, '1:3078'), scheduleOf(line, now), now, now + 60 * MINUTE).map(({ epochMs }) => epochMs);
    const told = arrivalsAt([line], '1:3078', now).map(({ scheduledArrivalMinutes }) => Math.round(now + scheduledArrivalMinutes * MINUTE)).filter(at => at >= now);
    expect(told.length).toBeGreaterThanOrEqual(2);
    for (const at of told) expect(planned).toContain(at);
    // Day and night alike.
    expect(scheduledDepartures(boardingAt(line, '1:3078'), scheduleOf(line, now), now, now + 1440 * MINUTE)).toHaveLength(72);
  }
});

test('buses only drive forward, at the pace of a bus, and come to a stop when their time says so', () => {
  for (const name of KOJORI_LINES) {
    const now = MOMENTS[2]!;
    const line = layKojoriLine(name, now);
    let before = new Map(vehiclesOf(line, now).map(bus => [bus.vehicleId, bus]));
    expect(before.size).toBeGreaterThanOrEqual(2);
    for (let at = now + 5_000; at < now + 40 * MINUTE; at += 5_000) {
      const buses = new Map(vehiclesOf(line, at).map(bus => [bus.vehicleId, bus]));
      for (const [id, bus] of buses) {
        const last = before.get(id);
        if (!last) continue;
        // 90 km/h is not a bus; TTC's own minutes allow for a little more than the limit here and there.
        expect(distanceMeters({ latitude: last.lat, longitude: last.lon }, { latitude: bus.lat, longitude: bus.lon })).toBeLessThan(140);
        const order = (stopId: string) => line.stops.findIndex(({ id: listed }) => listed === stopId);
        if (last.nextStopId) expect(order(bus.nextStopId)).toBeGreaterThanOrEqual(order(last.nextStopId));
        // As it turns from one stop to the next, it is at the stop.
        if (last.nextStopId && bus.nextStopId !== last.nextStopId) {
          const stop = line.stops[order(last.nextStopId)]!;
          expect(distanceMeters({ latitude: bus.lat, longitude: bus.lon }, { latitude: stop.lat, longitude: stop.lon })).toBeLessThan(300);
        }
      }
      before = buses;
    }
  }
});

test('a bus waits at its first stop with no next one, as TTC tells it', () => {
  const now = MOMENTS[0]!;
  const line = layKojoriLine('380_toKojori', now);
  const waiting = vehiclesOf(line, now).filter(({ nextStopId }) => !nextStopId);
  expect(waiting).toHaveLength(1);
  expect(waiting[0]).toMatchObject({ lat: line.stops[0]!.lat, lon: line.stops[0]!.lon });
  expect(arrivalsAt([line], line.stops.at(-1)!.id, now)).toEqual([]);
});

test('a line without a road or a timetable drives from stop to stop', () => {
  const stops = [41.7, 41.71, 41.72].map((lat, index) => ({ id: `1:${index}`, name: `${index}`, lat, lon: 44.8 }));
  const line = layLine({ routeId: 'r', patternSuffix: '0:01', shortName: '324', color: '', mode: 'BUS', headsign: '', stops, every: 15, first: { inMinutes: 0 }, openedAt: MOMENTS[1]! });
  expect(line.offsets[2]!).toBeCloseTo(2 * line.offsets[1]!, 1);
  expect(scheduleOf(line, MOMENTS[1]!)[0]!.stops[2]!.arrivalTimes.split(',')).toHaveLength(96);
  expect(vehiclesOf(line, line.punctual + MINUTE)[0]).toMatchObject({ nextStopId: '1:1', lon: 44.8 });
});

test('stops that share a minute of the timetable are passed one by one', () => {
  expect(smoothOffsets([0, 1, 1, 2], [0, 100, 200, 300])).toEqual([0, 1, 1.5, 2]);
  const end = smoothOffsets([0, 1, 1], [0, 100, 200]);
  expect(end[2]!).toBeGreaterThan(1);
  expect(Math.floor(end[2]!)).toBe(1);
});

test('the address may choose one of three languages and nothing else', () => {
  expect(languageIn('?lang=ka')).toBe('ka');
  expect(languageIn('?lang=de')).toBeNull();
  expect(languageIn('?lang=__proto__&theme=dark')).toBeNull();
  expect(demoLanguage('', ['de-DE', 'ru-RU'])).toBe('ru');
  expect(demoLanguage('?lang=en', ['ru-RU'])).toBe('en');
  expect(demoLanguage('', ['de'])).toBe('en');
});

test('roads are sent the way TTC sends them', async () => {
  const { encodePolyline } = await import('./polyline');
  const points = [{ latitude: 41.69123, longitude: 44.80111 }, { latitude: 41.6, longitude: 44.9 }, { latitude: 41.7, longitude: 44.7 }];
  expect(decodeGooglePolyline(encodePolyline(points))).toEqual(points);
});
