// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it, mock } from 'bun:test';

mock.module('@react-native-async-storage/async-storage', () => ({ default: { getAllKeys: async () => [] } }));
const { readUsedBefore, usedBefore } = await import('@/services/used-before');
const { readStoredFavorites, readyKojoriTrips } = await import('@/transit/legacy');

/** What the app does with a phone as an update or an install finds it. */
function opening(storage: Record<string, string>) {
  return readStoredFavorites(storage['@kojori_favorites_v1'] ?? null, { usedBefore: usedBefore(Object.keys(storage)) });
}

describe('who is new', () => {
  it('a fresh install', () => {
    expect(opening({}).kind).toBe('new');
  });

  it('a visitor who comes from the landing page, which shares its storage with the web app', () => {
    expect(opening({ 'gzaap-landing-lang': 'ru' }).kind).toBe('new');
  });

  it('not somebody with 2.0 and its starter trips, touched or not', () => {
    const { toKojori, toTbilisi } = readyKojoriTrips();
    const state = { version: 2 as const, favorites: [toKojori, toTbilisi], selectedId: 'legacy:toKojori' };
    const stored = opening({ '@kojori_favorites_v1': JSON.stringify(state), '@ttc_query_log_v1': '[]' });
    expect(stored).toEqual({ kind: 'saved', state, backup: null });
  });

  it('not somebody with 2.0 and trips of their own', () => {
    const boarding = { route: { id: '1:R1', shortName: '326', longName: 'A - B', mode: 'BUS' }, pattern: { patternSuffix: '0:01', headsign: 'B' }, stop: { id: '1:815', label: 'Rustaveli' } };
    const own = { version: 2, favorites: [{ id: 'trip:a:b', title: 'Work', boardings: [boarding], stopId: '1:815' }], selectedId: 'trip:a:b' };
    const stored = opening({ '@kojori_favorites_v1': JSON.stringify(own) });
    expect(stored.kind === 'saved' && stored.state.favorites.map(({ title }) => title)).toEqual(['Work']);
  });

  it('not somebody who took all trips off in 2.0: they are asked for one, and nothing comes back by itself', () => {
    const none = { version: 2 as const, favorites: [], selectedId: null };
    expect(opening({ '@kojori_favorites_v1': JSON.stringify(none) })).toEqual({ kind: 'saved', state: none, backup: null });
  });

  // Every key Kojoring Time 2026.9.23 wrote. Settings are only there once something was changed.
  for (const key of ['@kojori_settings_v2', '@ttc_query_log_v1', '@ttc_stop_names_v2', '@ttc_schedule_1:R97505_0_01', '@ttc_route_stops_toKojori', '@kojori_last_location_v1']) {
    it(`not somebody with Kojoring Time who has only ${key}`, () => {
      expect(opening({ [key]: '{}' }).kind).toBe('migrate');
    });
  }

  it('not somebody whose storage is broken', () => {
    expect(opening({ '@kojori_favorites_v1': '{"version":2,"favor' }).kind).toBe('unreadable');
    expect(opening({ '@kojori_settings_v2': 'not json' }).kind).toBe('migrate');
  });

  it('nobody, when the storage cannot be read', async () => {
    expect(usedBefore(null)).toBe(true);
    expect(await readUsedBefore({ getAllKeys: async () => { throw new Error('disk'); } })).toBe(true);
    expect(await readUsedBefore({ getAllKeys: async () => [] })).toBe(false);
  });
});
