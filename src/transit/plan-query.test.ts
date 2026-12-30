// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { QueriesObserver, QueryClient } from '@tanstack/react-query';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';
import type { ArrivalTime, SchedulePeriod } from '@/services/ttc';

import { boardingKey, busesPlaced, notLeftYet, startsAtBoarding, transitTime, tripStartEpochMs, type Boarding, type TransitRoute } from './model';
import { hasAnswered, plannedAndSeen } from './near-board';
import { boardingOf, networkStopInfo, readNetwork, type NetworkFile } from './network';
import { withBusesNotLeft, withOurTimes } from './our-times';
import { passedDepartures } from './passed-stop';

const stored = new Map<string, string>();
mock.module('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: async (key: string) => stored.get(key) ?? null,
  setItem: async (key: string, value: string) => { stored.set(key, value); },
  removeItem: async (key: string) => { stored.delete(key); },
  getAllKeys: async () => [...stored.keys()],
  multiGet: async (keys: string[]) => keys.map(key => [key, stored.get(key) ?? null]),
  multiRemove: async (keys: string[]) => { keys.forEach(key => stored.delete(key)); },
} }));
const { arrivalsQuery, glancePlanQuery, planQuery, RESTS_AFTER_REFUSAL, scheduleQuery } = await import('./data');

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const way = network.ways.find(({ route, headsign }) => route.shortName === '324' && headsign.en.includes('Baratashvili'))!;
const boarding = (index: number) => boardingOf(way, way.stops[index]!, 'en');
const at = (time: string) => Date.parse(`2026-12-30T${time.length === 5 ? `${time}:00` : time}+04:00`);
const plus = (time: string, minutes: number) => transitTime(at(time) + minutes * 60_000);

/** TTC's timetable of the whole line: two minutes from stop to stop. */
const STARTS = ['13:00', '13:30', '14:00', '14:30'];
const timetable: SchedulePeriod[] = [{
  fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: ['2026-12-30'],
  stops: way.stops.map(({ id, name }, position) => ({ id, name: name.en, position, arrivalTimes: STARTS.map(start => plus(start, 2 * position)).join(',') })),
}];

const realFetch = globalThis.fetch;
const clients: QueryClient[] = [];
/** As in the app, where what has been loaded is kept for a day unless the query says otherwise. */
function phone(answer: () => Response | Promise<Response>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: 60_000, gcTime: 24 * 60 * 60_000 } } });
  clients.push(client);
  const asked: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    asked.push(String(input));
    return answer();
  }) as typeof fetch;
  return { client, asked };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
afterEach(() => {
  globalThis.fetch = realFetch;
  clients.splice(0).forEach(client => client.clear());
  stored.clear();
});

describe('the timetable of a line that is only looked at', () => {
  it('has the whole line, is asked for once for all its stops and is not kept on the phone', async () => {
    const { client, asked } = phone(() => Response.json(timetable));
    const [first, later] = await Promise.all([client.fetchQuery(planQuery(boarding(0), true)), client.fetchQuery(planQuery(boarding(6), true))]);
    expect(first[0]!.stops).toHaveLength(way.stops.length);
    expect(later).toBe(first);
    expect(await client.fetchQuery(glancePlanQuery(boarding(3), true))).toBe(first);
    expect(asked).toHaveLength(1);
    expect(stored.size).toBe(0);
    // A square has fifty lines; they must not stay for the day that everything else does.
    expect(client.getQueryCache().find({ queryKey: planQuery(boarding(0), true).queryKey })!.gcTime).toBeLessThanOrEqual(30 * 60_000);
  });

  it('is the one a trip has brought already', async () => {
    const { client, asked } = phone(() => Response.json([]));
    client.setQueryData(scheduleQuery(boarding(0)).queryKey, timetable);
    expect(await client.fetchQuery(planQuery(boarding(6), true))).toBe(timetable);
    expect(asked).toEqual([]);
  });
});

describe('one bus on its way and the next one still where the line starts', () => {
  const stops = way.stops.map(stop => networkStopInfo(stop, 'en'));
  const bus = (vehicleId: string, index: number, nextStopId: string) => ({ vehicleId, nextStopId, heading: 0, lat: way.stops[index]!.lat, lon: way.stops[index]!.lon });
  const waiting = bus('1:2', 0, '');
  const MINE = 7;
  /** The first departures a look at the line shows, put together as `useFavoriteDepartures` does. */
  async function look(index: number, now: number, vehicles: ReturnType<typeof bus>[], live?: { minutes: number; planned: number }, plan = timetable) {
    const { client } = phone(() => Response.json(plan));
    const periods = await client.fetchQuery(glancePlanQuery(boarding(index), true));
    const mine: Boarding = boarding(index);
    const arrivals: ArrivalTime[] = live ? [{
      shortName: '324', color: '', headsign: '', patternSuffix: way.patternSuffix, vehicleMode: 'BUS',
      realtime: true, realtimeArrivalMinutes: live.minutes, scheduledArrivalMinutes: live.planned,
    }] : [];
    const list = plannedAndSeen(mine, periods, { arrivals, at: now }, now);
    const leavesAt = busesPlaced(mine, periods, vehicles, now) ? notLeftYet(mine, periods, stops, vehicles, now, now) : null;
    const rows = withBusesNotLeft(
      withOurTimes(list, new Map(), []),
      new Map(leavesAt == null ? [] : [[boardingKey(mine), { leavesAt, here: startsAtBoarding(mine, periods, now) }]]),
      row => tripStartEpochMs(mine, periods, row.scheduledEpochMs), now,
    );
    return { periods, mine, leavesAt, list, rows };
  }

  it('says the live time of the bus that comes at a stop along the line, as the list before it does', async () => {
    // Left at 13:30, is between the third stop and the fourth, and is due here at 13:44.
    const { leavesAt, list, rows } = await look(MINE, at('13:36'), [bus('1:1', 3, way.stops[4]!.id), waiting], { minutes: 7, planned: 8 });
    expect(leavesAt).toBeNull();
    expect(rows[0]).toMatchObject({ live: true, epochMs: at('13:43') });
    expect(rows[0]!.notLeft).toBeUndefined();
    expect(rows[0]!.epochMs).toBe(list[0]!.epochMs);
  });

  it('does not say at the first stop that the bus which has gone is still there', async () => {
    const { leavesAt, rows } = await look(0, at('13:36'), [bus('1:1', 3, way.stops[4]!.id), waiting]);
    expect(leavesAt).toBeNull();
    expect(transitTime(rows[0]!.epochMs)).toBe('14:00');
    expect(rows.some(({ notLeft }) => notLeft)).toBe(false);
  });

  it('knows the departure whose bus has driven past the stop', async () => {
    const { periods, mine } = await look(MINE, at('13:46'), []);
    // Ahead of its time by three minutes: it was here at about 13:41.
    const passed = passedDepartures(mine, periods, [bus('1:1', MINE + 2, way.stops[MINE + 3]!.id)], {}, at('13:46'));
    expect(passed).toEqual([`${boardingKey(mine)}/${at('13:44')}`]);
  });

  it('goes on telling a bus that has truly not left', async () => {
    const { leavesAt, rows } = await look(MINE, at('13:36'), [waiting], { minutes: 14, planned: 8 });
    expect(leavesAt).toBe(at('13:30'));
    expect(rows[0]!.notLeft).toEqual({ leavesAt: at('13:30'), here: false });
  });

  it('does not say so where the timetable cannot place a bus that is on the road', async () => {
    const road = [bus('1:1', 3, way.stops[4]!.id), waiting];
    const short = [{ ...timetable[0]!, stops: timetable[0]!.stops.filter((_, index) => index === 0 || index === MINE) }];
    expect((await look(MINE, at('13:36'), road, undefined, short)).leavesAt).toBeNull();
    // Some buses begin later on the line: its lists do not line up.
    const uneven = [{ ...timetable[0]!, stops: timetable[0]!.stops.map((stop, index) => index < 2 ? stop : { ...stop, arrivalTimes: `12:00,${stop.arrivalTimes}` }) }];
    expect((await look(MINE, at('13:36'), road, undefined, uneven)).leavesAt).toBeNull();
    expect((await look(MINE, at('13:36'), road, undefined, [])).leavesAt).toBeNull();
  });
});

describe('coming back to "Buses nearby" while TTC refuses', () => {
  const plans = () => [0, 1, 2].map(index => glancePlanQuery({ ...boarding(0), pattern: { patternSuffix: `${index}:01`, headsign: '' } }, true));
  const visit = async (client: QueryClient, queries: object[]) => {
    const observer = new QueriesObserver(client, queries as never);
    const leave = observer.subscribe(() => {});
    await settle();
    return { observer, leave };
  };

  it('asks for the timetables again only after a minute, or at once when told to', async () => {
    let refuses = true;
    const { client, asked } = phone(() => refuses ? new Response('', { status: 403 }) : Response.json(timetable));
    (await visit(client, plans())).leave();
    expect(asked).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) (await visit(client, plans())).leave();
    expect(asked).toHaveLength(3);

    // A list that comes to the same lines among others asks only for the others.
    const other = glancePlanQuery({ ...boarding(0), pattern: { patternSuffix: '9:01', headsign: '' } }, true);
    const more = await visit(client, []);
    more.observer.setQueries([...plans(), other] as never);
    await settle();
    expect(asked).toHaveLength(4);
    await Promise.all(more.observer.getCurrentResult().map(({ refetch }) => refetch()));
    expect(asked).toHaveLength(8);
    more.leave();

    const later = Date.now() + 61_000;
    const clock = spyOn(Date, 'now').mockImplementation(() => later);
    try {
      refuses = false;
      const { observer, leave } = await visit(client, plans());
      expect(asked).toHaveLength(11);
      expect(observer.getCurrentResult().every(({ isSuccess }) => isSuccess)).toBe(true);
      leave();
      (await visit(client, plans())).leave();
      expect(asked).toHaveLength(11);
    } finally {
      clock.mockRestore();
    }
  });

  it('goes on saying that nobody knows the time while a refused question is asked again', async () => {
    let answer: () => Response | Promise<Response> = () => new Promise<Response>(() => {});
    const { client } = phone(() => answer());
    const later = { ...boarding(0), pattern: { patternSuffix: '9:01', headsign: '' } };
    const ask = (active: boolean, plan: boolean) => [
      { ...arrivalsQuery(boarding(0), 'en', active), ...RESTS_AFTER_REFUSAL }, glancePlanQuery(later, plan),
    ] as never;
    const observer = new QueriesObserver(client, ask(false, false));
    const leave = observer.subscribe(() => {});
    const said = () => hasAnswered(observer.getCurrentResult()[0], observer.getCurrentResult()[1]);
    const states = () => observer.getCurrentResult().map(({ isLoading }) => isLoading);
    const refuse = () => new Response('', { status: 403 });
    /** A question that hangs until it is refused. */
    const hang = () => {
      let end = () => {};
      const held = new Promise<Response>(done => { end = () => done(refuse()); });
      answer = () => held;
      return () => end();
    };
    await settle();
    expect(said()).toBe(false);
    expect(hasAnswered(undefined, undefined)).toBe(false);

    // The first question says nothing until there is an answer; the timetable has not been asked for.
    let end = hang();
    observer.setQueries(ask(true, false));
    await settle();
    expect([states(), said()]).toEqual([[true, false], false]);
    end();
    await settle();
    expect(said()).toBe(true);

    // The timetable's own first question is awaited too.
    end = hang();
    observer.setQueries(ask(true, true));
    await settle();
    expect([states(), said()]).toEqual([[false, true], false]);
    end();
    await settle();
    expect(said()).toBe(true);

    // Both asked again: loading once more, and nothing new is known until the next refusal.
    end = hang();
    const again = Promise.all(observer.getCurrentResult().map(({ refetch }) => refetch()));
    await settle();
    expect([states(), said()]).toEqual([[true, true], true]);
    end();
    await again;
    expect([states(), said()]).toEqual([[false, false], true]);
    leave();
  });

  it('holds for what leaves a stop as well, also with an older answer at hand, and for no other screen', async () => {
    const { client, asked } = phone(() => new Response('', { status: 403 }));
    const arrivals = arrivalsQuery(boarding(0), 'en', true);
    client.setQueryData(arrivals.queryKey, [], { updatedAt: Date.now() - 40_000 });
    const resting = [{ ...arrivals, ...RESTS_AFTER_REFUSAL }];
    (await visit(client, resting)).leave();
    (await visit(client, resting)).leave();
    expect(asked).toHaveLength(1);
    (await visit(client, [arrivals])).leave();
    expect(asked).toHaveLength(2);
  });
});
