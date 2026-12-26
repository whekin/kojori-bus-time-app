// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import type { Boarding } from './model';
import { boardingKey, mergeTransitArrivals, scheduledDepartures } from './model';
import { nextOf, plannedAndSeen, type BoardRow } from './near-board';
import { oneRowPerBus, rememberHidden } from './one-row-per-bus';
import { withOurTimes } from './our-times';

const boarding = (id: string, shortName: string, stop = '1:815'): Boarding => ({
  route: { id, shortName, longName: '', mode: 'BUS' }, pattern: { patternSuffix: '1:01', headsign: '' }, stop: { id: stop, label: '' },
});
const LINE = boarding('1:R98500', '326');
const clock = (time: string) => Date.parse(`2026-12-26T${time.length > 5 ? time : `${time}:00`}+04:00`);
/** By the timetable alone. */
const planned = (time: string, at = LINE) => ({
  key: `${boardingKey(at)}/${clock(time)}`, boarding: at, live: false, epochMs: clock(time), scheduledEpochMs: clock(time), confirmed: true,
});
/** A live bus, tied by TTC to the trip of `trip`. */
const live = (time: string, trip: string, at = LINE) => ({ ...planned(trip, at), live: true, epochMs: clock(time) });
const hiddenOf = (rows: Parameters<typeof oneRowPerBus>[0], more?: Parameters<typeof oneRowPerBus>[1]) =>
  oneRowPerBus(rows, more).doubled.map(({ scheduledEpochMs }) => new Date(scheduledEpochMs + 4 * 3_600_000).toISOString().slice(11, 16));

describe('one row for one bus', () => {
  it('hides the departure a bus of another trip comes for', () => {
    const rows = [planned('19:26'), live('19:28', '19:58'), planned('19:42')];
    expect(hiddenOf(rows)).toEqual(['19:26']);
    expect(oneRowPerBus(rows).rows).toEqual([rows[1]!, rows[2]!]);
    // Late by half an hour, or at the same minute.
    expect(hiddenOf([planned('19:26'), live('19:26', '18:55')])).toEqual(['19:26']);
    // "326 due 19:24 · not confirmed" over a live 19:28 is the same bus.
    expect(hiddenOf([live('19:28', '18:50'), planned('19:24')])).toEqual(['19:24']);
  });

  it('counts five minutes as the clock shows them', () => {
    expect(hiddenOf([planned('19:24'), live('19:29:50', '19:58')])).toEqual(['19:24']);
    expect(hiddenOf([planned('19:24'), live('19:30:05', '19:58')])).toEqual([]);
    expect(hiddenOf([planned('19:35'), live('19:30:05', '19:58')])).toEqual(['19:35']);
  });

  it('hides one departure for one bus, the nearest', () => {
    expect(hiddenOf([planned('19:24'), planned('19:27'), live('19:28', '19:58'), planned('19:31')])).toEqual(['19:27']);
    expect(hiddenOf([planned('19:24'), planned('19:27'), live('19:28', '19:58'), live('19:26', '18:50')]).sort()).toEqual(['19:24', '19:27']);
  });

  it('hides nothing for a bus that comes for its own departure', () => {
    // Every four minutes, and all of them there.
    expect(hiddenOf([planned('19:20'), live('19:25', '19:24'), planned('19:28'), planned('19:32')])).toEqual([]);
    // It is nearer to another one.
    expect(hiddenOf([live('19:28', '19:24'), planned('19:29')])).toEqual(['19:29']);
  });

  it('knows a bus that fits no trip', () => {
    const stray = { ...live('19:28', '19:28'), key: `${boardingKey(LINE)}/live/29834848`, unscheduled: true };
    expect(hiddenOf([planned('19:25'), stray])).toEqual(['19:25']);
  });

  it('keeps to one line, way and stop', () => {
    for (const other of [boarding('1:R98501', '301'), boarding('1:R98500', '326', '1:822'), { ...LINE, pattern: { patternSuffix: '0:01', headsign: '' } }]) {
      expect(hiddenOf([planned('19:26'), live('19:28', '19:58', other)])).toEqual([]);
    }
  });

  it('leaves 380 and 316 alone', () => {
    for (const kojori of [boarding('1:R97505', '380'), boarding('1:R98445', '316')]) {
      expect(hiddenOf([planned('19:26', kojori), live('19:28', '19:58', kojori)])).toEqual([]);
    }
  });

  it('never hides the followed one, nor another instead of it', () => {
    const followed = planned('19:26').key;
    expect(hiddenOf([planned('19:23'), planned('19:26'), live('19:28', '19:58')], { followed })).toEqual([]);
  });

  it('hides nothing without a live bus', () => {
    const rows = [planned('19:26'), planned('19:29')];
    expect(oneRowPerBus(rows, { hidden: new Set([rows[0]!.key]) })).toEqual({ rows, doubled: [], back: [] });
  });
});

describe('from one refresh to the next', () => {
  /** What is hidden at each of these live minutes, one after another. */
  function run(minutes: string[], rows: ReturnType<typeof planned>[]) {
    let hidden: ReadonlySet<string> = new Set();
    return minutes.map(minute => {
      const { doubled, back } = oneRowPerBus([...rows, live(minute, '19:58')], { hidden });
      hidden = rememberHidden(hidden, doubled.map(({ key }) => key), back, clock('19:20'));
      return doubled.map(({ scheduledEpochMs }) => (scheduledEpochMs - clock('19:00')) / 60_000).join();
    });
  }

  it('does not come and go with the live minute', () => {
    expect(run(['19:28', '19:30', '19:29', '19:32', '19:30'], [planned('19:24')])).toEqual(['24', '24', '24', '24', '24']);
    // Once it is back, it stays until the bus is as near again.
    expect(run(['19:29', '19:33', '19:32', '19:30', '19:29'], [planned('19:24')])).toEqual(['24', '', '', '', '24']);
  });

  it('does not change over to the neighbour either', () => {
    expect(run(['19:26', '19:28', '19:27', '19:28'], [planned('19:24'), planned('19:30')])).toEqual(['24', '24', '24', '24']);
  });

  it('remembers while the bus is out of sight, and not forever', () => {
    const row = planned('19:24');
    const hidden = rememberHidden(new Set(), [row.key], [], clock('19:20'));
    expect(rememberHidden(hidden, [], oneRowPerBus([row], { hidden }).back, clock('19:21'))).toBe(hidden);
    expect(rememberHidden(hidden, [row.key], [], clock('19:21'))).toBe(hidden);
    expect(rememberHidden(hidden, [], [], clock('23:00')).size).toBe(0);
  });
});

it('gives the near-you board and Buses the same next bus', () => {
  const NOW = clock('19:20');
  const plan = [{
    fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: ['2026-12-26'],
    stops: [{ id: '1:815', name: '', position: 1, arrivalTimes: '19:26,19:42,19:58' }],
  }] as unknown as Parameters<typeof plannedAndSeen>[1];
  const arrivals = [{ shortName: '326', patternSuffix: '1:01', realtime: true, realtimeArrivalMinutes: 8, scheduledArrivalMinutes: 38, vehicleMode: 'BUS' }] as unknown as Parameters<typeof mergeTransitArrivals>[2];
  const near = oneRowPerBus(plannedAndSeen(LINE, plan, { arrivals, at: NOW }, NOW)).rows;
  const buses = oneRowPerBus(withOurTimes(mergeTransitArrivals(LINE, scheduledDepartures(LINE, plan, NOW - 480_000, NOW + 86_400_000), arrivals, NOW, NOW), new Map(), [])).rows;
  expect(nextOf({ meters: 40 } as BoardRow, near, NOW)).toEqual({ minutes: 8, live: true });
  expect(buses[0]).toMatchObject({ live: true, epochMs: clock('19:28') });
  expect(near.map(({ key }) => key).sort()).toEqual(buses.map(({ key }) => key).sort());
});
