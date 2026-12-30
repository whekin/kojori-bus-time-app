// @ts-nocheck
import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { BAKED_AT } from '@/assets/ttc-baked';
import { NEW_YEAR_316, newYear316 } from '@/transit/fixtures/new-year-316';
import type { TtcOfflineSnapshot } from './ttc-offline';

const storage = new Map<string, string>();

mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.delete(key);
    },
    getAllKeys: async () => [...storage.keys()],
    multiGet: async (keys: string[]) => keys.map(key => [key, storage.get(key) ?? null]),
    multiRemove: async (keys: string[]) => {
      keys.forEach(key => storage.delete(key));
    },
    clear: async () => {
      storage.clear();
    },
  },
}));

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function writeEnvelope(key: string, cachedAt: number, data: unknown = []) {
  storage.set(key, JSON.stringify({ cachedAt, data }));
}

function installFetchMock(failScheduleOnce = false) {
  let scheduleCalls = 0;
  let stopDetailCalls = 0;
  let fetchCalls = 0;

  globalThis.fetch = mock(async (input: RequestInfo | URL) => {
    fetchCalls += 1;
    const url = String(input);

    if (url.includes('/schedule?')) {
      scheduleCalls += 1;
      if (failScheduleOnce && scheduleCalls === 1) {
        return new Response('broken', { status: 500 });
      }
      return Response.json([]);
    }

    if (url.includes('/stops-of-patterns?')) {
      return Response.json([
        { stop: { id: '1:999', name: 'Mock stop', lat: 41.7, lon: 44.8 } },
      ]);
    }

    if (url.includes('/polylines?')) {
      const suffix = new URL(url).searchParams.get('patternSuffixes') ?? '0:01';
      return Response.json({ [suffix]: { encodedValue: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' } });
    }

    if (url.includes('/v2/stops/')) {
      stopDetailCalls += 1;
      const id = url.match(/\/v2\/stops\/([^?]+)/)?.[1] ?? '1:999';
      return Response.json({ id, name: `Stop ${id}` });
    }

    return Response.json({});
  }) as unknown as typeof fetch;

  return {
    fetchCalls: () => fetchCalls,
    scheduleCalls: () => scheduleCalls,
    stopDetailCalls: () => stopDetailCalls,
  };
}

describe('ttc offline sync progress', () => {
  let offline: typeof import('./ttc-offline');

  beforeEach(async () => {
    storage.clear();
    installFetchMock();
    offline = await import('./ttc-offline');
    offline.__resetTtcOfflineStateForTests();
    offline.__setTtcOfflineThrottleMsForTests(0);
  });

  afterEach(() => {
    offline.__resetTtcOfflineStateForTests();
    storage.clear();
  });

  it('reports bundled freshness for every dataset when cache is empty', async () => {
    const client = makeQueryClient();
    const bakedAt = new Date(BAKED_AT).getTime();

    await offline.hydrateTtcOfflineData(client);

    const snapshot = offline.getTtcOfflineSnapshot();
    expect(snapshot.oldestEffectiveSyncAt).toBe(bakedAt);
    expect(snapshot.lastSyncAt).toBe(bakedAt);
    expect(Object.values(snapshot.datasetSync).map(sync => sync.source)).toEqual([
      'bundled',
      'bundled',
      'bundled',
    ]);
    expect(snapshot.datasetSync.schedules.effectiveUpdatedAt).toBe(bakedAt);
  });

  it('hydrates arbitrary-route downloads and removes them without deleting favorites', async () => {
    const transit = await import('@/transit/data');
    const client = makeQueryClient();
    const boarding = { route: { id: '1:R216088', shortName: '101', longName: 'Test', mode: 'BUS' }, pattern: { patternSuffix: '1:01', headsign: 'School' }, stop: { id: '1:2949', label: 'School' } };
    const options = transit.scheduleQuery(boarding);
    await client.fetchQuery(options);
    const restored = makeQueryClient();
    storage.set('@ttc_transit_v1:corrupt', JSON.stringify({ queryKey: ['transit', 'catalog', 'ka'], updatedAt: Date.now(), data: {} }));
    await transit.hydrateTransitCache(restored);
    expect(restored.getQueryData(options.queryKey)).toEqual([]);
    expect(restored.getQueryData(['transit', 'catalog', 'ka'])).toBeUndefined();
    storage.set('@kojori_favorites_v1', 'favorite-101');
    await offline.clearAllTtcCache(restored);
    expect(storage.get('@kojori_favorites_v1')).toBe('favorite-101');
    expect([...storage.keys()].some(key => key.startsWith('@ttc_transit_v1:'))).toBe(false);
  });

  it('does not mark old bundled or downloaded timetables fresh merely by hydrating them', async () => {
    const transit = await import('@/transit/data');
    const { ROUTES } = await import('./ttc');
    const route = ROUTES['380'];
    const client = makeQueryClient();
    offline.loadBakedData(client);
    const cachedAt = Date.parse('2026-05-01T00:00:00Z');
    writeEnvelope(`@ttc_schedule_${route.id}_0_01`, cachedAt, []);
    await offline.hydrateTtcOfflineData(client);
    await transit.hydrateTransitCache(client);
    expect(client.getQueryState(['transit', 'schedule', `${route.id}/0:01`])?.dataUpdatedAt).toBe(Date.parse(BAKED_AT));
    expect(client.getQueryData(['transit', 'schedule', `${route.id}/0:01`]).length).toBeGreaterThan(0);
    const newer = Date.parse(BAKED_AT) + 1000;
    writeEnvelope(`@ttc_schedule_${route.id}_0_01`, newer, []);
    await transit.hydrateTransitCache(client);
    expect(client.getQueryState(['transit', 'schedule', `${route.id}/0:01`])?.dataUpdatedAt).toBe(newer);
    expect(client.getQueryState(['transit', 'schedule', `${route.id}/1:01`])?.dataUpdatedAt).toBe(Date.parse(BAKED_AT));
  });

  describe('when TTC gives no timetable', () => {
    const line = { route: { id: '1:R97505', shortName: '380', longName: 'Test', mode: 'BUS' }, pattern: { patternSuffix: '0:01', headsign: 'Kojori' }, stop: { id: '1:853', label: 'Stop' } };
    const day = [{ fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: ['2027-01-10'], stops: [{ id: '1:853', name: 'Stop', arrivalTimes: '7:02' }] }];
    const later = new Date(Date.parse(BAKED_AT) + 86_400_000).toISOString();

    /** TTC refuses; our site answers with `site`. */
    async function ask(site: () => Response, boarding = line, times = 1) {
      const { forgetSiteTimetable, SITE_TIMETABLE_URL } = await import('./site-timetable');
      const transit = await import('@/transit/data');
      forgetSiteTimetable();
      let asked = 0;
      globalThis.fetch = mock(async (input: RequestInfo | URL) => {
        if (String(input) !== SITE_TIMETABLE_URL) return new Response('no', { status: 403 });
        asked += 1;
        return site();
      }) as unknown as typeof fetch;
      const client = makeQueryClient();
      await transit.hydrateTransitCache(client);
      const options = transit.scheduleQuery(boarding);
      for (let i = 0; i < times; i += 1) await client.fetchQuery({ ...options, staleTime: 0 }).catch(() => {});
      return { client, transit, state: client.getQueryState(options.queryKey), asked: () => asked };
    }

    it('takes a newer one from our site and keeps it, and TTC still counts as silent', async () => {
      const { state, transit } = await ask(() => Response.json({ version: 1, bakedAt: later, schedules: { '380_toKojori': day } }));
      expect(state).toMatchObject({ data: day, dataUpdatedAt: Date.parse(later), status: 'error', fetchStatus: 'idle' });
      const restored = makeQueryClient();
      await transit.hydrateTransitCache(restored);
      expect(restored.getQueryData(['transit', 'schedule', '1:R97505/0:01'])).toEqual(day);
    });

    it('keeps its own when the site has nothing newer, nothing readable or no answer', async () => {
      const same = { version: 1, bakedAt: BAKED_AT, schedules: { '380_toKojori': day } };
      for (const site of [
        () => Response.json(same),
        () => Response.json({ ...same, bakedAt: later, version: 2 }),
        () => Response.json({ ...same, bakedAt: later, schedules: { '380_toKojori': [{ stops: 'none' }] } }),
        () => Response.json({ ...same, bakedAt: later, schedules: {} }),
        () => new Response('<html>', { status: 200 }),
        () => new Response('no', { status: 404 }),
      ]) {
        const { state } = await ask(site);
        expect(state.dataUpdatedAt).toBe(Date.parse(BAKED_AT));
        expect(state.data.length).toBeGreaterThan(0);
        expect(state.data).not.toEqual(day);
      }
    });

    it('asks our site once for a while, and never about other routes', async () => {
      const answer = () => Response.json({ version: 1, bakedAt: later, schedules: { '380_toKojori': day } });
      expect((await ask(answer, line, 3)).asked()).toBe(1);
      expect((await ask(answer, { ...line, route: { ...line.route, id: '1:R216088' } })).asked()).toBe(0);
    });
  });

  describe('after midnight, when TTC no longer lists the day whose night buses are still running', () => {
    const line = { route: { id: '1:R98445', shortName: '316', longName: '', mode: 'BUS' }, pattern: { patternSuffix: '0:01', headsign: 'Tbilisi' }, stop: { id: '1:3078', label: 'Kojori Center' } };
    const key = ['transit', 'schedule', '1:R98445/0:01'];
    const eve = newYear316('toTbilisi');
    const at = (time: string) => Date.parse(`${time}:00+04:00`);
    /** TTC's answer in the night to 1 January: the calendar begins anew. */
    const listed = newYear316('toTbilisi', ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'])
      .filter(({ fromDay }) => fromDay !== 'THURSDAY').map(period => period.fromDay === 'MONDAY' ? { ...period, toDay: 'THURSDAY' } : period);
    const night = async (client: QueryClient) => {
      const { scheduledDepartures, transitTime } = await import('@/transit/model');
      return scheduledDepartures(line, client.getQueryData(key), at('2027-01-01T00:00'), at('2027-01-01T04:00')).map(({ epochMs }) => transitTime(epochMs));
    };
    const seed = (client: QueryClient) => client.setQueryData(key, eve, { updatedAt: at('2026-12-31T12:00') });
    afterEach(() => setSystemTime());

    async function refreshed(how: 'query' | 'settings') {
      const transit = await import('@/transit/data');
      const client = makeQueryClient();
      seed(client);
      globalThis.fetch = mock(async () => Response.json(listed)) as unknown as typeof fetch;
      if (how === 'query') await client.fetchQuery({ ...transit.scheduleQuery(line), staleTime: 0 });
      else await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });
      return { client, transit };
    }

    it('keeps them through a refresh and a restart, and drops them a day later', async () => {
      for (const how of ['query', 'settings'] as const) {
        storage.clear();
        setSystemTime(at('2027-01-01T00:12'));
        const { client, transit } = await refreshed(how);
        expect(await night(client)).toEqual(NEW_YEAR_316.nightAtKojoriCenter);
        const restored = makeQueryClient();
        await transit.hydrateTransitCache(restored);
        expect(await night(restored)).toEqual(NEW_YEAR_316.nightAtKojoriCenter);
        // Asked again in the same night, and only then next day.
        setSystemTime(at('2027-01-01T03:00'));
        await client.fetchQuery({ ...transit.scheduleQuery(line), staleTime: 0 });
        expect(await night(client)).toEqual(NEW_YEAR_316.nightAtKojoriCenter);
        setSystemTime(at('2027-01-02T09:00'));
        await client.fetchQuery({ ...transit.scheduleQuery(line), staleTime: 0 });
        expect(client.getQueryData(key)).toEqual(listed);
      }
    });

    it('takes them from an older download when a newer timetable came with the app or from our site', async () => {
      const { keepLastNight } = await import('@/transit/model');
      const now = at('2027-01-01T00:12');
      const kept = keepLastNight(listed, eve, now);
      expect(kept).toHaveLength(listed.length + 1);
      expect(kept.at(-1)).toMatchObject({ fromDay: 'THURSDAY', toDay: 'THURSDAY', serviceDates: ['2026-12-31'] });
      // Nothing to add: yesterday is there, nobody knew it, or the timetable has no dates.
      expect(keepLastNight(kept, eve, now)).toBe(kept);
      expect(keepLastNight(listed, undefined, now)).toBe(listed);
      expect(keepLastNight([], eve, now)).toEqual([]);
      const undated = listed.map(period => ({ ...period, serviceDates: [] }));
      expect(keepLastNight(undated, eve, now)).toBe(undated);
      // A day left out of a calendar that begins before it is a real gap.
      const gap = [{ ...listed[0], serviceDates: ['2026-12-30', '2027-01-01'] }];
      expect(keepLastNight(gap, eve, now)).toBe(gap);

      // An older download beside a newer timetable at hand.
      const transit = await import('@/transit/data');
      setSystemTime(now);
      const newer = Date.parse(BAKED_AT) + 2 * 86_400_000 * 365;
      writeEnvelope('@ttc_schedule_1:R98445_0_01', newer, listed);
      storage.set(`@ttc_transit_v1:${JSON.stringify(key)}`, JSON.stringify({ queryKey: key, data: kept, updatedAt: newer - 1000 }));
      const client = makeQueryClient();
      await transit.hydrateTransitCache(client);
      expect(client.getQueryState(key)?.dataUpdatedAt).toBe(newer);
      expect(await night(client)).toEqual(NEW_YEAR_316.nightAtKojoriCenter);
    });
  });

  it('clears transit cache while preserving settings, location and unrelated queries', async () => {
    const client = makeQueryClient();
    storage.set('@kojori_settings_v2', 'saved favorites');
    storage.set('@kojori_last_location_v1', 'saved location');
    storage.set('@ttc_schedule_old_route', 'old schedule');
    storage.set('@ttc_route_polylines_v2_toKojori', 'old geometry');
    storage.set('@ttc_stop_names_v1', 'old stop names');
    storage.set('@ttc_query_log_v1', 'diagnostic history');
    client.setQueryData(['schedule', 'route', 'pattern'], []);
    client.setQueryData(['arrivals', 'stop'], []);
    client.setQueryData(['unrelated'], 'keep');

    await offline.clearAllTtcCache(client);

    expect(storage.get('@kojori_settings_v2')).toBe('saved favorites');
    expect(storage.get('@kojori_last_location_v1')).toBe('saved location');
    expect(storage.has('@ttc_schedule_old_route')).toBe(false);
    expect(storage.has('@ttc_route_polylines_v2_toKojori')).toBe(false);
    expect(storage.has('@ttc_stop_names_v1')).toBe(false);
    expect(storage.get('@ttc_query_log_v1')).toBe('diagnostic history');
    expect(client.getQueryData(['schedule', 'route', 'pattern'])).toBeUndefined();
    expect(client.getQueryData(['arrivals', 'stop'])).toBeUndefined();
    expect(client.getQueryData(['unrelated'])).toBe('keep');
  });

  it('delivers a Settings refresh to the transit queries the screens read', async () => {
    const transit = await import('@/transit/data');
    const { ROUTES } = await import('./ttc');
    const client = makeQueryClient();
    const boarding = {
      route: { id: ROUTES['380'].id, shortName: '380', longName: '', mode: 'BUS' },
      pattern: { patternSuffix: ROUTES['380'].toKojori, headsign: 'Kojori' },
      stop: { id: '1:2994', label: 'Elene Akhvlediani Street' },
    };
    await transit.hydrateTransitCache(client);
    expect(client.getQueryData(transit.scheduleQuery(boarding).queryKey).length).toBeGreaterThan(0);
    // The stops that come with the app start where the bus waits as well.
    expect(transit.stopsQuery(boarding, 'en').initialData.slice(0, 2).map(stop => stop.id)).toEqual(['1:2994', '1:3932']);

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });
    expect(client.getQueryData(transit.scheduleQuery(boarding).queryKey)).toEqual([]);

    await offline.refreshTtcOfflineDataset(client, 'routeStops', { force: true });
    expect(
      client.getQueryData(transit.stopsQuery(boarding, 'en').queryKey).map(stop => stop.id),
    ).toEqual(['1:2994', '1:999']);

    await offline.refreshTtcOfflineDataset(client, 'polylines', { force: true });
    expect(client.getQueryData(transit.geometryQuery(boarding).queryKey).length).toBeGreaterThan(0);
  });

  it('reports request progress for a forced schedule refresh', async () => {
    const client = makeQueryClient();
    const snapshots: TtcOfflineSnapshot[] = [];
    const unsubscribe = offline.subscribeTtcOfflineStatus(() => {
      snapshots.push({ ...offline.getTtcOfflineSnapshot() });
    });

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });
    unsubscribe();

    expect(snapshots.some(snapshot => snapshot.activeDataset === 'schedules')).toBe(true);
    expect(snapshots.some(snapshot => snapshot.totalRequests === 4)).toBe(true);
    expect(snapshots.some(snapshot => snapshot.completedRequests === 4)).toBe(true);
    expect(offline.getTtcOfflineSnapshot().lastCompletedDataset).toBe('schedules');
  });

  it('does not auto-refresh before hydration and coalesces concurrent startup checks', async () => {
    const client = makeQueryClient();
    expect(await offline.refreshTtcOfflineDataIfDue(client)).toBe(false);
    await offline.hydrateTtcOfflineData(client);
    const now = Math.max(Date.now(), new Date(BAKED_AT).getTime() + 8 * 24 * 60 * 60_000);
    const results = await Promise.all([
      offline.refreshTtcOfflineDataIfDue(client, now),
      offline.refreshTtcOfflineDataIfDue(client, now),
    ]);
    expect(results).toEqual([true, false]);
    expect(await offline.refreshTtcOfflineDataIfDue(client, now + 60_000)).toBe(false);
    expect(offline.getTtcOfflineSnapshot().scheduleRevision).toBeGreaterThan(1);
  });

  it('retries failed background refreshes after cooldown without discarding saved schedules', async () => {
    const client = makeQueryClient();
    await offline.hydrateTtcOfflineData(client);
    client.setQueryData(['schedule', 'saved'], ['offline timetable']);
    const now = Math.max(Date.now(), new Date(BAKED_AT).getTime() + 8 * 24 * 60 * 60_000);
    globalThis.fetch = mock(async () => new Response('unavailable', { status: 500 }));
    expect(await offline.refreshTtcOfflineDataIfDue(client, now)).toBe(true);
    expect(offline.getTtcOfflineSnapshot().error).not.toBeNull();
    expect(offline.getTtcOfflineSnapshot().scheduleRevision).toBe(1);
    expect(client.getQueryData(['schedule', 'saved'])).toEqual(['offline timetable']);
    expect(await offline.refreshTtcOfflineDataIfDue(client, now + 60_000)).toBe(false);
    installFetchMock();
    expect(await offline.refreshTtcOfflineDataIfDue(client, now + 5 * 60_000)).toBe(true);
    expect(offline.getTtcOfflineSnapshot().error).toBeNull();
    expect(offline.getTtcOfflineSnapshot().scheduleRevision).toBe(2);
  });

  it('clears downloaded schedules after an in-flight refresh finishes without losing favorites', async () => {
    const client = makeQueryClient();
    storage.set('@kojori_settings_v2', 'saved favorites');
    await Promise.all([
      offline.refreshTtcOfflineDataset(client, 'schedules', { force: true }),
      offline.clearAllTtcCache(client),
    ]);
    expect(storage.get('@kojori_settings_v2')).toBe('saved favorites');
    expect([...storage.keys()].filter(key => key !== '@ttc_query_log_v1')).toEqual(['@kojori_settings_v2']);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(offline.getTtcOfflineSnapshot().lastHydratedAt).toBeNull();
  });

  it('coalesces duplicate refreshes and queues different datasets', async () => {
    const client = makeQueryClient();
    const fetchMock = installFetchMock();
    await Promise.all([
      offline.refreshTtcOfflineDataset(client, 'schedules', { force: true }),
      offline.refreshTtcOfflineDataset(client, 'schedules', { force: true }),
    ]);
    expect(fetchMock.scheduleCalls()).toBe(4);
    expect(fetchMock.fetchCalls()).toBe(4);
    await Promise.all([
      offline.refreshTtcOfflineDataset(client, 'schedules', { force: true }),
      offline.warmTtcOfflineData(client),
    ]);
    expect(fetchMock.scheduleCalls()).toBe(8);
    expect(offline.getTtcOfflineSnapshot().datasetSync.routeStops.source).toBe('cache');
    expect(offline.getTtcOfflineSnapshot().datasetSync.polylines.source).toBe('cache');
  });

  it('updates only schedule freshness after a forced schedule refresh', async () => {
    const client = makeQueryClient();
    const bakedAt = new Date(BAKED_AT).getTime();

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });

    const snapshot = offline.getTtcOfflineSnapshot();
    expect(snapshot.datasetSync.schedules.source).toBe('cache');
    expect(snapshot.datasetSync.routeStops.source).toBe('bundled');
    expect(snapshot.datasetSync.polylines.source).toBe('bundled');
    expect(snapshot.oldestEffectiveSyncAt).toBe(bakedAt);
    expect(snapshot.lastSyncAt).toBe(bakedAt);
  });

  it('skips network requests when non-forced schedule cache is fresh', async () => {
    const client = makeQueryClient();
    const fetchMock = installFetchMock();
    const { ROUTES } = await import('./ttc');
    const pairs = [
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toKojori },
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toTbilisi },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toKojori },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toTbilisi },
    ];

    for (const pair of pairs) {
      await offline.writeScheduleCache(pair.routeId, pair.patternSuffix, []);
    }

    await offline.refreshTtcOfflineDataset(client, 'schedules');

    expect(fetchMock.fetchCalls()).toBe(0);
    expect(offline.getTtcOfflineSnapshot().totalRequests).toBe(0);
    expect(offline.getTtcOfflineSnapshot().lastCompletedDataset).toBe('schedules');
  });

  it('uses the oldest route-stop part timestamp when route-stop cache is complete', async () => {
    const client = makeQueryClient();
    const older = new Date('2026-05-01T08:00:00Z').getTime();
    const newer = new Date('2026-05-02T08:00:00Z').getTime();

    writeEnvelope('@ttc_route_stops_toKojori', older);
    writeEnvelope('@ttc_route_stops_toTbilisi', newer);

    await offline.hydrateTtcOfflineData(client);

    const routeStops = offline.getTtcOfflineSnapshot().datasetSync.routeStops;
    expect(routeStops.source).toBe('cache');
    expect(routeStops.cachedParts).toBe(2);
    expect(routeStops.totalParts).toBe(2);
    expect(routeStops.lastCacheSyncAt).toBe(older);
    expect(routeStops.effectiveUpdatedAt).toBe(older);
  });

  it('reports partial route-stop freshness without marking the dataset complete', async () => {
    const client = makeQueryClient();
    const cachedAt = new Date('2026-05-02T08:00:00Z').getTime();

    writeEnvelope('@ttc_route_stops_toKojori', cachedAt);

    await offline.hydrateTtcOfflineData(client);

    const routeStops = offline.getTtcOfflineSnapshot().datasetSync.routeStops;
    expect(routeStops.source).toBe('partial-cache');
    expect(routeStops.cachedParts).toBe(1);
    expect(routeStops.totalParts).toBe(2);
    expect(routeStops.lastCacheSyncAt).toBe(cachedAt);
    expect(routeStops.effectiveUpdatedAt).toBe(cachedAt);
  });

  it('records partial errors when one forced schedule request fails', async () => {
    const client = makeQueryClient();
    installFetchMock(true);

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });

    const snapshot = offline.getTtcOfflineSnapshot();
    expect(snapshot.completedRequests).toBe(4);
    expect(snapshot.error).toContain('schedules');
    expect(snapshot.lastCompletedDataset).toBe('schedules');
  });

  it('sets nextRequestAt while waiting between throttled requests', async () => {
    const client = makeQueryClient();
    const snapshots: TtcOfflineSnapshot[] = [];
    offline.__setTtcOfflineThrottleMsForTests(1);
    const unsubscribe = offline.subscribeTtcOfflineStatus(() => {
      snapshots.push({ ...offline.getTtcOfflineSnapshot() });
    });

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });
    unsubscribe();

    expect(snapshots.some(snapshot => typeof snapshot.nextRequestAt === 'number')).toBe(true);
  });

  it('does not wait between requests by default', async () => {
    const client = makeQueryClient();
    const snapshots: TtcOfflineSnapshot[] = [];
    offline.__resetTtcOfflineStateForTests();
    const unsubscribe = offline.subscribeTtcOfflineStatus(() => {
      snapshots.push({ ...offline.getTtcOfflineSnapshot() });
    });

    await offline.refreshTtcOfflineDataset(client, 'schedules', { force: true });
    unsubscribe();

    expect(snapshots.some(snapshot => typeof snapshot.nextRequestAt === 'number')).toBe(false);
    expect(offline.getTtcOfflineSnapshot().completedRequests).toBe(4);
  });

  it('keeps dataset step progress while warming all offline data', async () => {
    const client = makeQueryClient();
    const snapshots: TtcOfflineSnapshot[] = [];
    const unsubscribe = offline.subscribeTtcOfflineStatus(() => {
      snapshots.push({ ...offline.getTtcOfflineSnapshot() });
    });

    await offline.warmTtcOfflineData(client);
    unsubscribe();

    expect(snapshots.some(snapshot => snapshot.activeDataset === 'schedules' && snapshot.activeDatasetStep === 1)).toBe(true);
    expect(snapshots.some(snapshot => snapshot.activeDataset === 'routeStops' && snapshot.activeDatasetStep === 2)).toBe(true);
    expect(snapshots.some(snapshot => snapshot.activeDataset === 'polylines' && snapshot.activeDatasetStep === 3)).toBe(true);
    expect(snapshots.some(snapshot => snapshot.totalRequests > 0 && snapshot.completedRequests > 0)).toBe(true);
  });

  it('forces every dataset when manually refreshing all offline data', async () => {
    const client = makeQueryClient();
    const fetchMock = installFetchMock();
    const { ROUTES } = await import('./ttc');
    const pairs = [
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toKojori },
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toTbilisi },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toKojori },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toTbilisi },
    ];

    for (const pair of pairs) {
      await offline.writeScheduleCache(pair.routeId, pair.patternSuffix, []);
    }

    await offline.warmTtcOfflineData(client, { force: true });

    expect(fetchMock.scheduleCalls()).toBe(4);
    expect(fetchMock.stopDetailCalls()).toBe(0);
    expect(offline.getTtcOfflineSnapshot().lastCompletedDataset).toBe('polylines');
  });

  it('skips recently refreshed datasets during a forced all refresh', async () => {
    const client = makeQueryClient();
    const fetchMock = installFetchMock();
    const { ROUTES } = await import('./ttc');
    const pairs = [
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toKojori },
      { routeId: ROUTES['380'].id, patternSuffix: ROUTES['380'].toTbilisi },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toKojori },
      { routeId: ROUTES['316'].id, patternSuffix: ROUTES['316'].toTbilisi },
    ];

    for (const pair of pairs) {
      await offline.writeScheduleCache(pair.routeId, pair.patternSuffix, []);
    }

    await offline.warmTtcOfflineData(client, { force: true, skipFreshMs: 3 * 60 * 60 * 1000 });

    expect(fetchMock.scheduleCalls()).toBe(0);
    expect(fetchMock.stopDetailCalls()).toBe(0);
    expect(offline.getTtcOfflineSnapshot().lastCompletedDataset).toBe('polylines');
  });
});
