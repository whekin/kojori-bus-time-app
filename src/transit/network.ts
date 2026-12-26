import type { ResolvedLanguage } from '@/i18n/languages';
import type { StopInfo, TtcLocale } from '@/services/ttc';

import type { Boarding, TransitPattern, TransitRoute } from './model';

/** assets/ttc-network.json as scripts/bake-ttc-network.ts writes it: names once, everything else by its number in a list. */
export type NetworkFile = {
  version: 1;
  updatedAt: string;
  /** In English and Georgian. */
  names: [en: string, ka: string][];
  /** Coordinates in hundred-thousandths of a degree, about a metre. */
  stops: [id: string, name: number, lat: number, lon: number][];
  lines: [routeId: string, ways: [patternSuffix: string, headsign: number, stops: number[]][]][];
};

export type NetworkName = Record<TtcLocale, string>;
export type NetworkStop = {
  id: string;
  lat: number;
  lon: number;
  name: NetworkName;
  /** What stops there; a bus if several do. */
  mode: string;
  /** The lines that call there. */
  routeIds: string[];
};
/** One line in one direction. TTC calls it a pattern. */
export type Way = {
  /** As `patternKey` makes it. */
  key: string;
  route: TransitRoute;
  patternSuffix: string;
  headsign: NetworkName;
  stops: NetworkStop[];
};
export type Network = {
  stops: NetworkStop[];
  stopById: Map<string, NetworkStop>;
  ways: Way[];
  waysOf: (routeId: string) => Way[];
};

/** Everything that runs in the city, from the file inside the app. `routes` is the list of lines baked along with it. */
export function readNetwork(file: NetworkFile, routes: TransitRoute[]): Network {
  const nameOf = (index: number): NetworkName => ({ en: file.names[index]![0], ka: file.names[index]![1] });
  const stops = file.stops.map(([id, name, lat, lon]): NetworkStop => ({
    id, lat: lat / 1e5, lon: lon / 1e5, name: nameOf(name), mode: '', routeIds: [],
  }));
  const routeById = new Map(routes.map(route => [route.id, route]));
  const byRoute = new Map<string, Way[]>();
  for (const [routeId, all] of file.lines) {
    const route = routeById.get(routeId);
    if (!route) continue;
    byRoute.set(routeId, all.map(([patternSuffix, headsign, indexes]) => ({
      key: `${routeId}/${patternSuffix}`, route, patternSuffix, headsign: nameOf(headsign), stops: indexes.map(index => stops[index]!),
    })));
    for (const stop of new Set(all.flatMap(([, , indexes]) => indexes).map(index => stops[index]!))) {
      stop.routeIds.push(routeId);
      if (!stop.mode || route.mode === 'BUS') stop.mode = route.mode;
    }
  }
  return {
    stops,
    stopById: new Map(stops.map(stop => [stop.id, stop])),
    ways: [...byRoute.values()].flat(),
    waysOf: routeId => byRoute.get(routeId) ?? [],
  };
}

export function networkStopInfo(stop: NetworkStop, locale: TtcLocale): StopInfo {
  return { id: stop.id, label: stop.name[locale], lat: stop.lat, lon: stop.lon };
}

/** As TTC would tell it, so that a trip made without TTC is no different from one made with it. */
export function wayPattern({ patternSuffix, headsign, stops }: Way, locale: TtcLocale): TransitPattern {
  const end = (stop: NetworkStop) => ({ id: stop.id, name: stop.name[locale] });
  return { patternSuffix, headsign: headsign[locale], firstStop: end(stops[0]!), lastStop: end(stops.at(-1)!) };
}

export function boardingOf(way: Way, stop: NetworkStop, locale: TtcLocale): Boarding {
  return { route: way.route, pattern: wayPattern(way, locale), stop: networkStopInfo(stop, locale) };
}

/** Both ends of a line, for a list. The catalog has them in English only. */
export function lineEnds(network: Network, route: TransitRoute, language: ResolvedLanguage) {
  const ways = network.waysOf(route.id);
  return language === 'ka' && ways.length > 1 ? [ways[1]!.headsign.ka, ways[0]!.headsign.ka] : route.longName.split(/\s+-\s+/);
}
