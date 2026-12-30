import type { ResolvedLanguage } from '@/i18n/languages';
import { russianName } from '@/i18n/russian-names';
import { localizedStopName, type OwnStopNames } from '@/i18n/stop-names';

import { distanceMeters, type TransitRoute } from './model';
import { compareRoutes, isLeftOut } from './near-board';
import { lineEnds, networkStopInfo, type Network, type NetworkStop } from './network';

/** Somewhere to go to, by the name people use. */
export type Destination = {
  id: string;
  latitude: number;
  longitude: number;
  /** A stop this near takes one there. */
  reach: number;
  names: Record<ResolvedLanguage, string>;
};
export type LineResult = { route: TransitRoute; ends: string[] };
/** The stops of one name in one place: both sides of a street, or a metro station and the bus stop over it. */
export type StopResult = {
  stop: NetworkStop;
  name: string;
  lines: number;
  /** The line that leaves the stop out at present, when there is no other. */
  notServed: TransitRoute | null;
};
export type SearchResults = { lines: LineResult[]; stops: StopResult[]; places: Destination[]; placesFirst: boolean };

const LANGUAGES: ResolvedLanguage[] = ['en', 'ka', 'ru'];
/** Stops of one name farther apart than this are different places. */
const ONE_PLACE_M = 500;
const MOST = { lines: 8, linesByName: 4, stops: 6, places: 3 };

/** What two spellings of a name have in common: no capitals, no quotes, one kind of space. */
export function plain(text: string) {
  return text.toLocaleLowerCase().replace(/[«»"„“”’'.,()]/g, '').replace(/ё/g, 'е').replace(/[\s–—-]+/g, ' ').trim();
}

/** Nobody types these first: "Metro Rustaveli" is looked for by "Rust". */
const KIND_FIRST = /^(метро|улица|проспект|площадь|მეტრო) /;

/** How well a name answers: 2 when it starts with what was typed, 1 when a word in it does. */
function match(name: string, query: string) {
  if (name.startsWith(query) || name.replace(KIND_FIRST, '').startsWith(query)) return 2;
  return name.includes(` ${query}`) ? 1 : 0;
}

const isNumber = (query: string) => /^\d/.test(query);

export type NetworkIndex = {
  network: Network;
  /** All names of a stop in one language. Russian ones are worked out when somebody types in Russian. */
  stopNames: (stop: NetworkStop, language: ResolvedLanguage) => string;
  lineNames: (route: TransitRoute, language: ResolvedLanguage) => string[];
};

/** Remembers names once they have been worked out: there are thousands, and every letter typed goes through them all. */
export function indexNetwork(network: Network, own: OwnStopNames = {}): NetworkIndex {
  const known = new Map<string, string>();
  const lines = new Map<string, string[]>();
  return {
    network,
    stopNames(stop, language) {
      const key = `${language}/${stop.id}`;
      let name = known.get(key);
      if (name === undefined) {
        const info = networkStopInfo(stop, language === 'ka' ? 'ka' : 'en');
        name = plain([...new Set([localizedStopName(info, language, undefined, own), info.label])].join(' | ')).replaceAll(' | ', ' ');
        known.set(key, name);
      }
      return name;
    },
    lineNames(route, language) {
      const key = `${language}/${route.id}`;
      if (!lines.has(key)) lines.set(key, lineEnds(network, route, language).map(end => plain((language === 'ru' ? russianName(end) : null) ?? end)));
      return lines.get(key)!;
    },
  };
}

/** The alphabet that was typed says which names can match. */
function languagesOf(query: string): ResolvedLanguage[] {
  if (/[а-яё]/i.test(query)) return ['ru'];
  if (/[ა-ჰ]/.test(query)) return ['ka'];
  return ['en'];
}

/** Tsavkisi is also typed as Тсавкиси. Match the village as soon as the prefix is clear. */
const queryOf = (typed: string) => plain(typed).replace(/(^| )тсавк/g, '$1цавк');

/** Whether a stop is called what was typed, or has that number on its sign. */
export function stopMatches({ stopNames }: NetworkIndex, stop: NetworkStop, typed: string) {
  const query = queryOf(typed).replace(/^#/, '');
  if (!query || stop.id.split(':').at(-1)!.startsWith(query)) return true;
  return languagesOf(query).some(language => match(stopNames(stop, language), query) > 0);
}

export function searchNetwork(
  { network, stopNames, lineNames }: NetworkIndex, routes: TransitRoute[], destinations: Destination[],
  typed: string, language: ResolvedLanguage, own: OwnStopNames = {},
): SearchResults {
  const query = queryOf(typed);
  if (!query) return { lines: [], stops: [], places: [], placesFirst: false };
  const languages = languagesOf(query);

  const lines = routes.flatMap(route => {
    const byNumber = route.shortName.toLocaleLowerCase().startsWith(query) ? (route.shortName.toLocaleLowerCase() === query ? 4 : 3) : 0;
    const byName = byNumber || isNumber(query) || query.length < 2 ? 0
      : Math.max(0, ...languages.flatMap(item => lineNames(route, item)).map(name => match(name, query)));
    return byNumber || byName ? [{ route, score: byNumber || byName }] : [];
  }).sort((a, b) => b.score - a.score || compareRoutes({ route: a.route, key: a.route.id }, { route: b.route, key: b.route.id }))
    .slice(0, isNumber(query) ? MOST.lines : MOST.linesByName)
    .map(({ route }) => ({ route, ends: lineEnds(network, route, language) }));

  const found = /^\d+$/.test(query) ? [] : network.stops
    .map(stop => ({ stop, score: Math.max(...languages.map(item => match(stopNames(stop, item), query))) }))
    .filter(({ score }) => score);
  // By line, so that a stop only some of its lines leave out keeps the others.
  const calling = (stop: NetworkStop) => stop.routeIds.filter(id => network.waysOf(id).some(way => way.stops.includes(stop) && !isLeftOut(way, stop)));
  const stops: (Omit<StopResult, 'notServed'> & { score: number; routeIds: Set<string> })[] = [];
  for (const { stop, score } of found.sort((a, b) => b.stop.routeIds.length - a.stop.routeIds.length)) {
    const name = localizedStopName(networkStopInfo(stop, language === 'ka' ? 'ka' : 'en'), language, undefined, own);
    const same = stops.find(other => other.name === name && distanceMeters(other.stop.lat, other.stop.lon, stop.lat, stop.lon) <= ONE_PLACE_M);
    if (same) {
      calling(stop).forEach(id => same.routeIds.add(id));
      same.score = Math.max(same.score, score);
    } else stops.push({ stop, name, lines: 0, score, routeIds: new Set(calling(stop)) });
  }
  const ranked = stops.sort((a, b) => b.score - a.score || b.routeIds.size - a.routeIds.size);
  // One stop of each street or settlement first: "Airport Settlement, …" six times over would hide the airport.
  const seen = new Set<string>();
  const [firsts, others]: [typeof ranked, typeof ranked] = [[], []];
  for (const entry of ranked) {
    const area = plain(entry.name).split(' ').slice(0, 2).join(' ');
    (seen.has(area) ? others : firsts).push(entry);
    seen.add(area);
  }
  const best = [...firsts, ...others].slice(0, MOST.stops);

  const places = query.length < 2 ? [] : destinations
    .map(place => ({ place, score: Math.max(...LANGUAGES.map(item => match(plain(place.names[item]), query))) }))
    .filter(({ score }) => score)
    .sort((a, b) => b.score - a.score)
    .slice(0, MOST.places);

  return {
    lines,
    stops: best.map(({ stop, name, routeIds }) => ({
      stop, name, lines: routeIds.size, notServed: routeIds.size ? null : network.waysOf(stop.routeIds[0]!)[0]?.route ?? null,
    })),
    places: places.map(({ place }) => place),
    placesFirst: places.some(({ score }) => score === 2),
  };
}
