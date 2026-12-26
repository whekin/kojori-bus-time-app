// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import type { ArrivalTime, Departure, SchedulePeriod } from './ttc';
import {
  combinedScheduleCoverage,
  computeUpcomingDepartures,
  getDepartureServiceBoundary,
  getLastDepartureToday,
  getLiveVehicleCountsForStop,
  getNextServiceDeparture,
  getUpcomingServiceDepartures,
  injectLiveDelayDemo,
  isFinalDepartureToday,
  mergeArrivalsIntoSchedule,
  resolveTtcLookupStopId,
  scheduleCoverageEnd,
  scheduleCoversDate,
  serviceDateString,
} from './ttc';

function makeDeparture(bus: '380' | '316', minsUntil: number, time: string): Departure {
  return {
    key: `${bus}-${time}`,
    bus,
    time,
    minsUntil,
    status: 'scheduled',
    scheduledTime: time,
  };
}

function makeArrival(
  bus: '380' | '316',
  realtimeArrivalMinutes: number,
  scheduledArrivalMinutes = realtimeArrivalMinutes,
): ArrivalTime {
  return {
    shortName: bus,
    color: '',
    headsign: '',
    patternSuffix: '',
    vehicleMode: 'BUS',
    realtime: true,
    realtimeArrivalMinutes,
    scheduledArrivalMinutes,
  };
}

function makeSchedule(
  serviceDates: string[],
  stopTimes: Record<string, string>,
): SchedulePeriod[] {
  return [
    {
      fromDay: 'MONDAY',
      toDay: 'SUNDAY',
      serviceDates,
      stops: Object.entries(stopTimes).map(([id, arrivalTimes], index) => ({
        id,
        name: id,
        position: index + 1,
        arrivalTimes,
      })),
    },
  ];
}

describe('resolveTtcLookupStopId', () => {
  it('uses Baratashvili for every TTC lookup when Elene is selected', () => {
    expect(resolveTtcLookupStopId('1:2994')).toBe('1:3932');
    expect(resolveTtcLookupStopId('1:3932')).toBe('1:3932');
  });
});

describe('mergeArrivalsIntoSchedule', () => {
  it('does not mark skipped earlier scheduled departures as cancelled', () => {
    const departures = [
      makeDeparture('380', 10, '18:00'),
      makeDeparture('380', 40, '18:30'),
    ];

    const result = mergeArrivalsIntoSchedule(departures, [makeArrival('380', 35)], new Date('2026-04-15T17:50:00+04:00'));

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'live']);
    expect(result[1].scheduledTime).toBe('18:30');
    expect(result.some(dep => dep.cancelled)).toBe(false);
  });

  it('keeps schedule unchanged when no realtime arrivals exist for route', () => {
    const departures = [
      makeDeparture('380', 10, '18:00'),
      makeDeparture('380', 40, '18:30'),
    ];

    const result = mergeArrivalsIntoSchedule(departures, [], new Date('2026-04-15T17:50:00+04:00'));

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result.some(dep => dep.cancelled)).toBe(false);
  });

  it('matches multiple live arrivals one-to-one in time order', () => {
    const departures = [
      makeDeparture('380', 10, '18:00'),
      makeDeparture('380', 25, '18:15'),
      makeDeparture('380', 40, '18:30'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 11), makeArrival('380', 41)],
      new Date('2026-04-15T17:50:00+04:00'),
    );

    expect(result.map(dep => dep.status)).toEqual(['live', 'scheduled', 'live']);
    expect(result[0].scheduledTime).toBe('18:00');
    expect(result[2].scheduledTime).toBe('18:30');
  });

  it('isolates matching per route', () => {
    const departures = [
      makeDeparture('380', 10, '18:00'),
      makeDeparture('316', 12, '18:02'),
      makeDeparture('316', 32, '18:22'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 30)],
      new Date('2026-04-15T17:50:00+04:00'),
    );

    expect(result.find(dep => dep.bus === '380')?.status).toBe('scheduled');
    expect(result.filter(dep => dep.bus === '316').map(dep => dep.status)).toEqual(['scheduled', 'live']);
  });

  it('drops scheduled-only departures once their minute has started', () => {
    const departures = [
      makeDeparture('380', 0, '17:50'),
      makeDeparture('380', 12, '18:02'),
    ];

    const result = mergeArrivalsIntoSchedule(departures, [], new Date('2026-04-15T17:50:00+04:00'));

    expect(result).toHaveLength(1);
    expect(result[0].time).toBe('18:02');
    expect(result[0].status).toBe('scheduled');
  });

  it('drops past scheduled-only departures', () => {
    const departures = [
      makeDeparture('380', -1, '17:49'),
      makeDeparture('380', 12, '18:02'),
    ];

    const result = mergeArrivalsIntoSchedule(departures, [], new Date('2026-04-15T17:50:00+04:00'));

    expect(result).toHaveLength(1);
    expect(result[0].time).toBe('18:02');
  });

  it('drops no-live current-minute scheduled departures at route-start stops', () => {
    const departures = [
      makeDeparture('316', 0, '15:00'),
      makeDeparture('316', 1, '15:01'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result).toHaveLength(1);
    expect(result[0].time).toBe('15:01');
    expect(result[0].status).toBe('scheduled');
  });

  it('shows delayed live arrivals whose scheduled departure is already in the past', () => {
    const departures = [
      makeDeparture('316', -2, '14:58'),
      makeDeparture('316', 28, '15:28'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 3, -2)],
      new Date('2026-04-15T15:00:00+04:00'),
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:03');
    expect(result[0].scheduledTime).toBe('14:58');
    expect(result[0].driftMinutes).toBe(5);
  });

  it('keeps a just-passed schedule anchor for a delayed live trip', () => {
    const departures = [
      makeDeparture('316', -1, '22:13'),
      makeDeparture('316', 26, '22:40'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 3, -1)],
      new Date('2026-04-15T22:14:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('22:17');
    expect(result[0].scheduledTime).toBe('22:13');
    expect(result[0].driftMinutes).toBe(4);
    expect(result[1].status).toBe('scheduled');
  });

  it('falls back to hard timetable matching when TTC scheduled ETA does not identify the trip', () => {
    const departures = [
      makeDeparture('316', -1, '22:13'),
      makeDeparture('316', 26, '22:40'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 3, 50)],
      new Date('2026-04-15T22:14:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('22:17');
    expect(result[0].scheduledTime).toBe('22:13');
    expect(result[0].driftMinutes).toBe(4);
    expect(result[1].status).toBe('scheduled');
  });

  it('ignores TTC scheduled ETA pointing at a trip hours away and matches by realtime', () => {
    const departures = [
      makeDeparture('316', 23, '20:52'),
      makeDeparture('316', 175, '23:24'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 22, 175)],
      new Date('2026-07-05T20:29:00+04:00'),
    );

    expect(result[0].status).toBe('live');
    expect(result[0].minsUntil).toBe(22);
    expect(result[0].scheduledTime).toBe('20:52');
    expect(result[0].driftMinutes).toBe(0);
    expect(result[1].status).toBe('scheduled');
    expect(result[1].time).toBe('23:24');
  });

  it('can attach an early live bus to a hard timetable row', () => {
    const departures = [
      makeDeparture('380', 24, '18:24'),
      makeDeparture('380', 54, '18:54'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 20, 80)],
      new Date('2026-04-15T18:00:00+04:00'),
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('18:20');
    expect(result[0].scheduledTime).toBe('18:24');
    expect(result[0].driftMinutes).toBe(-4);
    expect(result[1].status).toBe('scheduled');
  });

  it('adds unmatched live arrivals instead of requiring an active schedule row', () => {
    const result = mergeArrivalsIntoSchedule(
      [],
      [makeArrival('316', 3, -10)],
      new Date('2026-04-15T15:00:00+04:00'),
    );

    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:03');
    expect(result[0].scheduledTime).toBeUndefined();
    expect(result[0].driftMinutes).toBeUndefined();
  });

  it('keeps live arrivals but drops stale TTC schedule anchors with absurd drift', () => {
    const result = mergeArrivalsIntoSchedule(
      [],
      [makeArrival('380', 71, -109)],
      new Date('2026-05-22T18:15:00+04:00'),
    );

    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('19:26');
    expect(result[0].scheduledTime).toBeUndefined();
    expect(result[0].scheduledMinsUntil).toBeUndefined();
    expect(result[0].driftMinutes).toBeUndefined();
  });

  it('drops absurd drift metadata from matched live arrivals too', () => {
    const departures = [
      makeDeparture('380', -4, '18:11'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 71, -4)],
      new Date('2026-05-22T18:15:00+04:00'),
    );

    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('19:26');
    expect(result[0].scheduledTime).toBeUndefined();
    expect(result[0].driftMinutes).toBeUndefined();
  });

  it('suppresses live arrivals that run far later than schedule at early route stops', () => {
    const departures = [
      makeDeparture('316', 1, '15:01'),
      makeDeparture('316', 31, '15:31'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 7, 1)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result.some(dep => dep.live)).toBe(false);
  });

  it('keeps late arrivals at route-start stops when an active bus confirms them', () => {
    const departures = [
      makeDeparture('316', 1, '15:01'),
      makeDeparture('316', 31, '15:31'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 12, 1)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3932', liveVehicleCounts: { '316': 1 } },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:12');
    expect(result[0].scheduledTime).toBe('15:01');
    expect(result[0].driftMinutes).toBe(11);
  });

  it('keeps slightly delayed live arrivals at route-start stops', () => {
    const departures = [
      makeDeparture('316', 1, '15:01'),
      makeDeparture('316', 31, '15:31'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 5, 1)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:05');
    expect(result[0].driftMinutes).toBe(4);
  });

  it('suppresses live arrivals that run far earlier than schedule at early route stops', () => {
    const departures = [
      makeDeparture('316', 8, '15:08'),
      makeDeparture('316', 38, '15:38'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 2, 8)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3932' },
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result[0].minsUntil).toBe(8);
    expect(result.some(dep => dep.live)).toBe(false);
  });

  it('suppresses cached noisy early-stop signals after local countdown adjustment', () => {
    const departures = [
      makeDeparture('316', 1, '15:01'),
      makeDeparture('316', 31, '15:31'),
    ];
    const now = new Date('2026-04-15T15:00:00+04:00');

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 8, 1)],
      now,
      now.getTime() - 60_000,
      { stopId: '1:3932' },
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result.some(dep => dep.live)).toBe(false);
  });

  it('keeps mid-route 316 live arrivals that run early at Kojori stops', () => {
    const departures = [
      makeDeparture('316', 11, '20:52'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 2, 166)],
      new Date('2026-07-05T20:41:00+04:00'),
      undefined,
      { stopId: '1:3782' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].minsUntil).toBe(2);
    expect(result[0].scheduledTime).toBe('20:52');
    expect(result[0].driftMinutes).toBe(-9);
  });

  it('still suppresses off-schedule 380 live arrivals at Kojori route-start stops', () => {
    const departures = [
      makeDeparture('380', 11, '20:52'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 2, 11)],
      new Date('2026-07-05T20:41:00+04:00'),
      undefined,
      { stopId: '1:4186', pattern: '1:01' },
    );

    expect(result.some(dep => dep.live)).toBe(false);
    expect(result[0].status).toBe('scheduled');
  });

  it('keeps early live arrivals further into the 380 and at the end of its line', () => {
    const at = (stopId: string, pattern: string, live: number) => mergeArrivalsIntoSchedule(
      [makeDeparture('380', 14, '20:55')],
      [makeArrival('380', live, 14)],
      new Date('2026-07-05T20:41:00+04:00'),
      undefined,
      { stopId, pattern, liveVehicleCounts: { '380': 1 } },
    )[0];

    // Kojori Center is the 17th stop: a quarter of the buses come more than 2 min early.
    expect(at('1:3078', '1:01', 10).status).toBe('live');
    expect(at('1:4186', '1:01', 10).status).toBe('scheduled');
    // The same stop is the last one the other way.
    expect(at('1:4186', '0:01', 10).status).toBe('live');
  });

  it('measures a live arrival by when the bus usually comes', () => {
    const departures = [
      { ...makeDeparture('380', 6, '18:06'), usualMinsUntil: -8, earliestLiveMinutes: -15 },
      { ...makeDeparture('380', 45, '18:45'), usualMinsUntil: 31, earliestLiveMinutes: 24 },
    ];
    const merge = (live: number, scheduled: number) => mergeArrivalsIntoSchedule(
      departures, [makeArrival('380', live, scheduled)], new Date('2026-04-15T18:00:00+04:00'), undefined, { liveVehicleCounts: { '380': 1 } },
    ).map(dep => (dep.live ? `${dep.scheduledTime} in ${dep.minsUntil}` : dep.time));

    // 14 minutes before the timetable, as on any other day.
    expect(merge(31, 45)).toEqual(['18:06', '18:45 in 31']);
    // TTC names no trip: by the timetable alone this would be the late 18:06.
    expect(merge(25, 300)).toEqual(['18:06', '18:45 in 25']);
    // Too soon for the 18:45 even so, whatever TTC calls it.
    expect(merge(22, 45)).toEqual(['18:06', '18:45']);
  });

  it('does not tie a live arrival to a departure it comes too early for', () => {
    const merge = (departures: Departure[]) => mergeArrivalsIntoSchedule(
      departures, [makeArrival('380', 2, 21)], new Date('2026-04-15T18:00:00+04:00'), undefined, { liveVehicleCounts: { '380': 1 } },
    ).map(dep => (dep.live ? `${dep.scheduledTime} in ${dep.minsUntil}` : dep.time));

    expect(merge([makeDeparture('380', 21, '18:21')])).toEqual(['18:21']);
    // A departure just past its time may still be coming, and then this is its bus.
    expect(merge([makeDeparture('380', -17, '17:43'), makeDeparture('380', 21, '18:21')])).toEqual(['17:43 in 2', '18:21']);
  });

  it('keeps live arrivals away from the early route zone', () => {
    const departures = [
      makeDeparture('316', 1, '15:01'),
      makeDeparture('316', 31, '15:31'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 7, 1)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3537' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:07');
  });

  it('keeps early-stop live arrivals within the schedule tolerance', () => {
    const departures = [
      makeDeparture('316', 10, '15:10'),
      makeDeparture('316', 31, '15:31'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 9, 10)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { stopId: '1:3078' },
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('15:09');
  });

  it('ignores stale live arrivals instead of counting them down indefinitely', () => {
    const departures = [
      makeDeparture('380', 1, '18:00'),
      makeDeparture('380', 20, '18:19'),
    ];
    const now = new Date('2026-04-15T17:59:00+04:00');
    const staleUpdatedAt = now.getTime() - 9 * 60_000;

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 10, 9)],
      now,
      staleUpdatedAt,
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result.some(dep => dep.live)).toBe(false);
  });

  it('drops locally expired live arrivals instead of pinning them at now', () => {
    const departures = [
      makeDeparture('316', 30, '21:52'),
    ];
    const now = new Date('2026-04-15T21:21:00+04:00');

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('316', 1, 30)],
      now,
      now.getTime() - 60_000,
      { stopId: '1:3932' },
    );

    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('scheduled');
    expect(result[0].minsUntil).toBe(30);
    expect(result.some(dep => dep.live)).toBe(false);
  });

  it('matches delayed live arrivals by TTC scheduled ETA, not nearest live ETA', () => {
    const departures = [
      makeDeparture('380', 1, '18:00'),
      makeDeparture('380', 15, '18:14'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 10, 1)],
      new Date('2026-04-15T17:59:00+04:00'),
    );

    expect(result[0].status).toBe('live');
    expect(result[0].time).toBe('18:09');
    expect(result[0].minsUntil).toBe(10);
    expect(result[0].driftMinutes).toBe(9);
    expect(result[1].status).toBe('scheduled');
  });

  it('keeps TTC live predictions scheduled when no active vehicle evidence exists', () => {
    const departures = [
      makeDeparture('380', 20, '19:35'),
      makeDeparture('380', 58, '20:13'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 57, 58)],
      new Date('2026-04-15T19:15:00+04:00'),
      undefined,
      { liveVehicleCounts: { '380': 0 } },
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result[1].time).toBe('20:13');
    expect(result[1].minsUntil).toBe(58);
  });

  it('limits live predictions to the number of active upstream vehicles', () => {
    const departures = [
      makeDeparture('380', 20, '19:35'),
      makeDeparture('380', 58, '20:13'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 19, 20), makeArrival('380', 57, 58)],
      new Date('2026-04-15T19:15:00+04:00'),
      undefined,
      { liveVehicleCounts: { '380': 1 } },
    );

    expect(result.map(dep => dep.status)).toEqual(['live', 'scheduled']);
    expect(result[0].time).toBe('19:34');
    expect(result[0].driftMinutes).toBe(0);
    expect(result[1].time).toBe('20:13');
    expect(result[1].minsUntil).toBe(58);
  });

  it('does not attach implausibly early live predictions to future timetable rows', () => {
    const departures = [
      makeDeparture('380', 20, '19:35'),
      makeDeparture('380', 58, '20:13'),
    ];

    const result = mergeArrivalsIntoSchedule(
      departures,
      [makeArrival('380', 1, 20)],
      new Date('2026-04-15T19:15:00+04:00'),
      undefined,
      { liveVehicleCounts: { '380': 1 } },
    );

    expect(result.map(dep => dep.status)).toEqual(['scheduled', 'scheduled']);
    expect(result[0].time).toBe('19:35');
    expect(result[0].minsUntil).toBe(20);
  });

  it('drops unmatched live arrivals when active vehicle evidence is required but missing', () => {
    const result = mergeArrivalsIntoSchedule(
      [],
      [makeArrival('316', 3, -10)],
      new Date('2026-04-15T15:00:00+04:00'),
      undefined,
      { liveVehicleCounts: { '316': 0 } },
    );

    expect(result).toHaveLength(0);
  });
});

describe('injectLiveDelayDemo', () => {
  it('injects one delayed live departure without creating cancellations', () => {
    const departures = [
      makeDeparture('380', 6, '18:00'),
      makeDeparture('380', 21, '18:15'),
    ];

    const result = injectLiveDelayDemo(departures, new Date('2026-04-15T17:54:00+04:00'));

    expect(result.some(dep => dep.status === 'cancelled')).toBe(false);
    expect(result.some(dep => dep.cancelled)).toBe(false);
    expect(result[0].status).toBe('live');
    expect(result[0].scheduledTime).toBe('18:00');
    expect(result[0].minsUntil).toBe(17);
  });
});

describe('service boundary helpers', () => {
  it('finds the last departure today while the next departure is not final yet', () => {
    const schedule380 = makeSchedule(['2026-04-15'], { '1:stop': '20:00,22:00' });
    const schedule316 = makeSchedule(['2026-04-15'], { '1:stop': '21:00' });
    const now = new Date('2026-04-15T19:30:00+04:00');
    const nextDeparture = makeDeparture('380', 30, '20:00');

    const finalDeparture = getLastDepartureToday(schedule380, schedule316, '1:stop', now);

    expect(finalDeparture?.bus).toBe('380');
    expect(finalDeparture?.time).toBe('22:00');
    expect(isFinalDepartureToday(nextDeparture, schedule380, schedule316, '1:stop', now)).toBe(false);
  });

  it('detects when the next departure is the final bus today', () => {
    const schedule380 = makeSchedule(['2026-04-15'], { '1:stop': '20:00' });
    const schedule316 = makeSchedule(['2026-04-15'], { '1:stop': '21:00' });
    const now = new Date('2026-04-15T20:30:00+04:00');
    const nextDeparture = makeDeparture('316', 30, '21:00');

    const boundary = getDepartureServiceBoundary(schedule380, schedule316, '1:stop', nextDeparture, now);

    expect(boundary.nextDepartureIsFinal).toBe(true);
    expect(boundary.serviceEndedToday).toBe(false);
    expect(boundary.finalDepartureToday?.time).toBe('21:00');
  });

  it('finds the next service after service ends today', () => {
    const schedule380 = makeSchedule(['2026-04-15', '2026-04-16'], { '1:stop': '20:00,22:00' });
    const schedule316 = makeSchedule(['2026-04-16'], { '1:stop': '08:30' });
    const now = new Date('2026-04-15T22:30:00+04:00');

    const boundary = getDepartureServiceBoundary(schedule380, schedule316, '1:stop', undefined, now);

    expect(boundary.hasServiceToday).toBe(true);
    expect(boundary.serviceEndedToday).toBe(true);
    expect(boundary.nextServiceDeparture?.date).toBe('2026-04-16');
    expect(boundary.nextServiceDeparture?.time).toBe('08:30');
  });

  it('finds the next available service when the route does not run today', () => {
    // Weekend-only service: 2026-04-15 is a Wednesday, so the next run is Saturday.
    const schedule380: SchedulePeriod[] = [
      { ...makeSchedule(['2026-04-18'], { '1:stop': '09:15' })[0], fromDay: 'SATURDAY', toDay: 'SUNDAY' },
    ];
    const now = new Date('2026-04-15T10:00:00+04:00');

    const nextService = getNextServiceDeparture(schedule380, undefined, '1:stop', now);

    expect(nextService?.date).toBe('2026-04-18');
    expect(nextService?.daysUntil).toBe(3);
    expect(nextService?.time).toBe('09:15');
  });

  it('returns multiple upcoming departures across service-day boundaries', () => {
    const schedule380 = makeSchedule(['2026-04-15'], { '1:stop': '20:00,22:00' });
    const schedule316 = makeSchedule(['2026-04-16'], { '1:stop': '08:30,09:15' });
    const now = new Date('2026-04-15T22:30:00+04:00');

    const departures = getUpcomingServiceDepartures(
      schedule380,
      schedule316,
      '1:stop',
      now,
      2,
    );

    expect(departures.map(departure => departure.time)).toEqual(['08:30', '09:15']);
    expect(departures.every(departure => departure.daysUntil === 1)).toBe(true);
  });

  it('uses the TTC lookup proxy stop for service-boundary checks', () => {
    const schedule380 = makeSchedule(['2026-04-15'], { '1:3932': '07:11,21:52' });
    const now = new Date('2026-04-15T21:00:00+04:00');
    const nextDeparture = makeDeparture('380', 52, '21:52');

    const boundary = getDepartureServiceBoundary(schedule380, undefined, '1:2994', nextDeparture, now);

    expect(boundary.hasServiceToday).toBe(true);
    expect(boundary.finalDepartureToday?.time).toBe('21:52');
    expect(boundary.nextDepartureIsFinal).toBe(true);
  });
});

describe('live vehicle evidence helpers', () => {
  it('counts only vehicles that have not passed the selected stop', () => {
    const schedule380 = makeSchedule(['2026-04-15'], {
      'stop-a': '10:00',
      'stop-b': '10:05',
      'stop-c': '10:10',
    });

    const counts = getLiveVehicleCountsForStop(
      schedule380,
      undefined,
      'stop-b',
      [
        { bus: '380', vehicleId: 'before', nextStopId: 'stop-a' },
        { bus: '380', vehicleId: 'arriving', nextStopId: 'stop-b' },
        { bus: '380', vehicleId: 'passed', nextStopId: 'stop-c' },
      ],
      new Date('2026-04-15T09:50:00+04:00'),
    );

    expect(counts['380']).toBe(2);
  });

  it('does not count already-started vehicles for a route-start stop', () => {
    const schedule316 = makeSchedule(['2026-04-15'], {
      '1:3932': '15:01',
      '1:853': '15:02',
    });

    const counts = getLiveVehicleCountsForStop(
      undefined,
      schedule316,
      '1:2994',
      [{ bus: '316', vehicleId: 'started', nextStopId: '1:853' }],
      new Date('2026-04-15T14:50:00+04:00'),
    );

    expect(counts['316']).toBe(0);
  });
});

describe('computeUpcomingDepartures', () => {
  it('does not label tomorrow as the final bus today when both days have the same departure time', () => {
    const schedule = makeSchedule([], { '1:stop': '08:00' });
    const now = new Date('2026-10-30T10:00:00+04:00');
    const [next] = computeUpcomingDepartures(schedule, undefined, '1:stop', 23 * 60, now);
    expect(next.serviceDate).toBe('2026-10-31');
    expect(getDepartureServiceBoundary(schedule, undefined, '1:stop', next, now).nextDepartureIsFinal).toBe(false);
  });

  it('uses the next day calendar when Friday rolls into Saturday', () => {
    const weekday = { ...makeSchedule([], { '1:stop': '07:00,23:50' })[0], fromDay: 'MONDAY', toDay: 'FRIDAY' };
    const weekend = { ...makeSchedule([], { '1:stop': '09:00' })[0], fromDay: 'SATURDAY', toDay: 'SUNDAY' };
    const result = computeUpcomingDepartures([weekday, weekend], undefined, '1:stop', 12 * 60, new Date('2026-10-30T23:40:00+04:00'));
    expect(result.map(dep => [dep.time, dep.minsUntil])).toEqual([['23:50', 10], ['09:00', 560]]);
  });

  it('does not invent next-day departures for a weekday-only route', () => {
    const weekday = { ...makeSchedule([], { '1:stop': '07:00' })[0], fromDay: 'MONDAY', toDay: 'FRIDAY' };
    expect(computeUpcomingDepartures([weekday], undefined, '1:stop', 12 * 60, new Date('2026-10-30T23:40:00+04:00'))).toEqual([]);
  });

  it('includes early tomorrow departures even when today has no service', () => {
    const monday = { ...makeSchedule([], { '1:stop': '00:10' })[0], fromDay: 'MONDAY', toDay: 'MONDAY' };
    const result = computeUpcomingDepartures([monday], undefined, '1:stop', 30, new Date('2026-11-01T23:55:00+04:00'));
    expect(result.map(dep => [dep.time, dep.minsUntil])).toEqual([['00:10', 15]]);
  });

  it('does not keep current-minute scheduled departures at route-start stops', () => {
    const schedule316 = makeSchedule(['2026-04-15'], { '1:3932': '15:00,15:01,15:10' });

    const result = computeUpcomingDepartures(
      undefined,
      schedule316,
      '1:3932',
      60,
      new Date('2026-04-15T15:00:00+04:00'),
    );

    expect(result.map(dep => dep.time)).toEqual(['15:01', '15:10']);
  });

  it('can include recent past departures as live matching anchors', () => {
    const schedule316 = makeSchedule(['2026-04-15'], { '1:3932': '14:59,15:00,15:01,15:10' });

    const result = computeUpcomingDepartures(
      undefined,
      schedule316,
      '1:3932',
      60,
      new Date('2026-04-15T15:00:00+04:00'),
      { includeRecentPast: true },
    );

    expect(result.map(dep => dep.time)).toEqual(['14:59', '15:00', '15:01', '15:10']);
  });

  it('does not keep current-minute or past scheduled departures away from route-start stops', () => {
    const schedule316 = makeSchedule(['2026-04-15'], { '1:2139': '14:58,15:00,15:10' });

    const result = computeUpcomingDepartures(
      undefined,
      schedule316,
      '1:2139',
      60,
      new Date('2026-04-15T15:00:00+04:00'),
    );

    expect(result.map(dep => dep.time)).toEqual(['15:10']);
  });
});

describe('schedule coverage', () => {
  const schedule = makeSchedule(['2026-08-15', '2026-08-16', '2026-08-17'], { '1:3932': '08:00,09:00' });

  it('reports whether a schedule covers a given local date', () => {
    expect(scheduleCoversDate(schedule, new Date('2026-08-16T23:30:00+04:00'))).toBe(true);
    expect(scheduleCoversDate(schedule, new Date('2026-08-18T00:30:00+04:00'))).toBe(false);
    expect(scheduleCoversDate(undefined, new Date('2026-08-16T00:00:00+04:00'))).toBe(false);
  });

  it('reports the last covered service date', () => {
    expect(scheduleCoverageEnd(schedule)).toBe('2026-08-17');
    expect(scheduleCoverageEnd([])).toBeNull();
    expect(scheduleCoverageEnd(undefined)).toBeNull();
  });

  it('treats an unloaded schedule set as unknown rather than expired', () => {
    expect(combinedScheduleCoverage([undefined, []], new Date('2026-08-20T00:00:00+04:00'))).toEqual({
      coversToday: true,
      coverageEnd: null,
    });
  });

  it('covers today when any loaded schedule still lists it', () => {
    const expired = makeSchedule(['2026-08-01'], { '1:3932': '08:00' });

    expect(combinedScheduleCoverage([expired, schedule], new Date('2026-08-17T06:00:00+04:00'))).toEqual({
      coversToday: true,
      coverageEnd: '2026-08-17',
    });
  });

  it('flags expiry once every loaded schedule has run past its service dates', () => {
    expect(combinedScheduleCoverage([schedule], new Date('2026-08-18T06:00:00+04:00'))).toEqual({
      coversToday: false,
      coverageEnd: '2026-08-17',
    });
  });
});

describe('Tbilisi service dates', () => {
  it('reads the service date and weekday on Tbilisi time, whatever the device zone', () => {
    // 22:30 UTC on Saturday is already 02:30 on Sunday in Tbilisi.
    expect(serviceDateString(new Date('2026-08-29T22:30:00Z'))).toBe('2026-08-30');
    const sundayOnly = makeSchedule(['2026-08-01'], { '1:3932': '07:30' });
    sundayOnly[0].fromDay = 'SUNDAY';
    sundayOnly[0].toDay = 'SUNDAY';
    expect(
      getUpcomingServiceDepartures(sundayOnly, undefined, '1:3932', new Date('2026-08-29T22:30:00Z'), 1)
        .map(dep => [dep.date, dep.time, dep.minsUntil]),
    ).toEqual([['2026-08-30', '07:30', 300]]);
  });
});

describe('schedule period fallback past serviceDates', () => {
  it('keeps returning departures after the baked service dates lapse', () => {
    const schedule380 = makeSchedule(['2026-08-15', '2026-08-16'], { '1:3932': '08:00,09:00' });

    const departures = getUpcomingServiceDepartures(
      schedule380,
      undefined,
      '1:3932',
      new Date('2026-08-30T07:00:00+04:00'),
      2,
    );

    expect(departures.map(dep => dep.time)).toEqual(['08:00', '09:00']);
    expect(departures[0].date).toBe('2026-08-30');
  });

  it('prefers the period whose weekday range matches the date', () => {
    const weekdays: SchedulePeriod[] = [
      { ...makeSchedule(['2026-08-17'], { '1:3932': '08:00' })[0], fromDay: 'MONDAY', toDay: 'FRIDAY' },
      { ...makeSchedule(['2026-08-22'], { '1:3932': '10:00' })[0], fromDay: 'SATURDAY', toDay: 'SUNDAY' },
    ];

    // 2026-08-30 is a Sunday, well past both periods' serviceDates.
    const sunday = getUpcomingServiceDepartures(weekdays, undefined, '1:3932', new Date('2026-08-30T06:00:00+04:00'), 1);
    expect(sunday.map(dep => dep.time)).toEqual(['10:00']);

    // 2026-08-31 is a Monday.
    const monday = getUpcomingServiceDepartures(weekdays, undefined, '1:3932', new Date('2026-08-31T06:00:00+04:00'), 1);
    expect(monday.map(dep => dep.time)).toEqual(['08:00']);
  });

  it('treats a MONDAY-SUNDAY period as covering every weekday', () => {
    const everyDay = makeSchedule(['2026-08-15'], { '1:3932': '07:30' });

    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const departures = getUpcomingServiceDepartures(
        everyDay,
        undefined,
        '1:3932',
        new Date(Date.parse('2026-09-01T06:00:00+04:00') + dayOffset * 86_400_000),
        1,
      );
      expect(departures.map(dep => dep.time)).toEqual(['07:30']);
    }
  });

  it('leaves a real gap on a weekday no period covers, even past the service dates', () => {
    const weekendOnly: SchedulePeriod[] = [
      { ...makeSchedule(['2026-04-18'], { '1:3932': '09:15' })[0], fromDay: 'SATURDAY', toDay: 'SUNDAY' },
    ];

    // 2026-09-02 is a Wednesday, months past the listed service date.
    const departures = getUpcomingServiceDepartures(weekendOnly, undefined, '1:3932', new Date('2026-09-02T06:00:00+04:00'), 1);

    expect(departures[0].date).toBe('2026-09-05');
    expect(departures[0].daysUntil).toBe(3);
  });

  it('still reports the timetable as unconfirmed while it serves those times', () => {
    const schedule = makeSchedule(['2026-08-15', '2026-08-16'], { '1:3932': '08:00' });

    expect(combinedScheduleCoverage([schedule], new Date('2026-08-30T00:00:00+04:00'))).toEqual({
      coversToday: false,
      coverageEnd: '2026-08-16',
    });
  });
});

describe('mergeArrivalsIntoSchedule live timing', () => {
  it('keeps an unchanged live estimate steady between ticks with exact elapsed time', () => {
    const fetchedAt = new Date('2026-04-15T17:00:00+04:00').getTime();
    const departures = [makeDeparture('380', 20, '17:20')];
    const counts = { liveVehicleCounts: { '380': 1 } as const, exactElapsed: true };
    const at = (seconds: number) => new Date(fetchedAt + seconds * 1000);
    const first = mergeArrivalsIntoSchedule(departures, [makeArrival('380', 22, 20)], at(10), fetchedAt, counts)
      .find(dep => dep.live)!;
    const later = mergeArrivalsIntoSchedule(
      departures.map(dep => ({ ...dep, minsUntil: dep.minsUntil - 50 / 60 })),
      [makeArrival('380', 22, 20)],
      at(60),
      fetchedAt,
      counts,
    ).find(dep => dep.live)!;
    const absolute = (dep: Departure, now: Date) => now.getTime() + dep.minsUntil * 60_000;
    expect(Math.abs(absolute(first, at(10)) - absolute(later, at(60)))).toBeLessThan(1000);
  });

  it('gives an unmatched live bus the same key on every refresh', () => {
    const fetchedAt = new Date('2026-04-15T17:00:00+04:00').getTime();
    const options = { liveVehicleCounts: { '380': 1 } as const, exactElapsed: true };
    const keyAt = (seconds: number) => mergeArrivalsIntoSchedule(
      [],
      [makeArrival('380', 12, 12)],
      new Date(fetchedAt + seconds * 1000),
      fetchedAt,
      options,
    )[0]?.key;
    expect(keyAt(5)).toBeDefined();
    expect(keyAt(5)).toBe(keyAt(50));
  });
});
