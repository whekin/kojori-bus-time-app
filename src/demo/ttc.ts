import { INITIAL_ROUTES } from '@/transit/data';
import type { Way } from '@/transit/network';
import { loadNetwork } from '@/transit/use-network';

import { encodePolyline } from './polyline';
import { OPENED_AT } from './session';
import { arrivalsAt, layLine, scheduleOf, vehiclesOf, type SimLine } from './simulation';
import { kojoriLines } from './timetable';
import { answerWith } from './ttc-transport';

/** A TTC of the demo's own. */
const lines = new Map<string, SimLine>(kojoriLines.map(line => [`${line.routeId}/${line.patternSuffix}`, line]));

/** Minutes between the buses of the other lines. Each fits a whole number of times into a day. */
const CITY_EVERY = [12, 15, 18, 20, 24];

/** Any other line of the city, from the list of stops inside the app. */
function lineOf({ key, route, patternSuffix, headsign, stops }: Way): SimLine {
  const known = lines.get(key);
  if (known) return known;
  const seed = [...key].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7);
  const every = route.mode === 'BUS' ? CITY_EVERY[seed % CITY_EVERY.length]! : 6;
  const line = layLine({
    routeId: route.id, patternSuffix, shortName: route.shortName, color: '00B38B', mode: route.mode, headsign: headsign.en,
    stops: stops.map(({ id, name, lat, lon }) => ({ id, name: name.en, lat, lon })),
    every, first: { inMinutes: seed % every }, openedAt: OPENED_AT,
  });
  lines.set(key, line);
  return line;
}

/** What TTC would say to a path; undefined for one the demo does not know. */
export async function answer(path: string, now: number): Promise<unknown> {
  const { pathname, searchParams } = new URL(path, 'https://demo.invalid');
  const [, version, kind, id, what] = pathname.split('/').map(decodeURIComponent);
  const suffix = searchParams.get('patternSuffix') ?? searchParams.get('patternSuffixes');
  // Where the first buses are must not wait for the list of the whole city: the map opens with them in view.
  const own = version === 'v3' && kind === 'routes' ? lines.get(`${id}/${suffix}`) : undefined;
  if (own && what === 'positions') return { [own.patternSuffix]: vehiclesOf(own, now) };
  if (own && what === 'schedule') return scheduleOf(own, now);
  const network = await loadNetwork();
  if (version === 'v3' && kind === 'routes') {
    if (!id) return INITIAL_ROUTES;
    const ways = network.waysOf(id);
    const locale = searchParams.get('locale') === 'ka' ? 'ka' : 'en';
    if (!what) {
      const route = INITIAL_ROUTES.find(item => item.id === id);
      return route && { ...route, patterns: ways.map(({ patternSuffix, headsign }) => ({ patternSuffix, headsign: headsign[locale] })) };
    }
    const way = ways.find(({ patternSuffix }) => patternSuffix === suffix);
    if (!way) return undefined;
    if (what === 'stops-of-patterns') return way.stops.map(({ id: stopId, name, lat, lon }) => ({ stop: { id: stopId, name: name[locale], lat, lon } }));
    const line = lineOf(way);
    if (what === 'schedule') return scheduleOf(line, now);
    if (what === 'positions') return { [way.patternSuffix]: vehiclesOf(line, now) };
    if (what === 'polylines') return { [way.patternSuffix]: { encodedValue: encodePolyline(line.metrics.points), color: line.color } };
  }
  if (version === 'v2' && kind === 'stops' && id) {
    const routes = network.stopById.get(id)?.routeIds ?? [];
    if (what === 'routes') return INITIAL_ROUTES.filter(route => routes.includes(route.id));
    if (what === 'arrival-times') return arrivalsAt(network.ways.filter(way => routes.includes(way.route.id)).map(lineOf), id, now);
  }
  return undefined;
}

answerWith(answer);
