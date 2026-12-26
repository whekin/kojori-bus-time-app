#!/usr/bin/env bun
/**
 * Every stop of TTC and the order of stops on every line and way, for assets/ttc-network.json. It is what lets somebody
 * new find their bus with no internet, or with TTC silent.
 *
 * `bun bake:ttc` runs it when the file is older than a week. By hand: `bun scripts/bake-ttc-catalog.ts`, which brings
 * the list of lines up to date as well. It asks about 1,100 small questions, three at a time: some two minutes.
 */
import { resolve } from 'node:path';

import { TTC_API_KEY, TTC_BASE } from '../src/services/ttc-endpoint';
import type { NetworkFile } from '../src/transit/network';

export const NETWORK_FILE = resolve(import.meta.dir, '../assets/ttc-network.json');
const AT_ONCE = 3;
/** Between two questions, whoever asks them. */
const PACE_MS = 110;
const OFTEN_ENOUGH_MS = 7 * 86_400_000;
/** Fewer than this is an answer that makes no sense, not a smaller city. */
const LEAST = { stops: 2_000, ways: 400 };

type Stop = { id: string; name: string; lat: number; lon: number };
type Route = { id: string; shortName: string; mode: string };
type Way = { patternSuffix: string; headsign: string };

let nextAt = 0;
async function ask<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const wait = nextAt - Date.now();
    nextAt = Math.max(nextAt, Date.now()) + PACE_MS;
    if (wait > 0) await Bun.sleep(wait);
    try {
      const response = await fetch(TTC_BASE + path, {
        headers: { 'x-api-key': process.env.TTC_API_KEY ?? TTC_API_KEY },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json() as T;
    } catch (error) {
      if (attempt === 3) throw new Error(`TTC did not answer ${path}: ${error instanceof Error ? error.message : error}`);
      await Bun.sleep(attempt * 5_000);
    }
  }
}

async function each<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index]!);
    }
  }));
  return results;
}

/** TTC leaves out where 380 and 316 to Kojori really start; the app adds it everywhere (see TTC_API.md). */
const KOJORI_START = '1:2994';
const TO_KOJORI = new Set(['1:R97505/0:01', '1:R98445/1:01']);
const GEORGIAN = /[ა-ჰ]/;

export async function bakeNetwork(routes: Route[], output = NETWORK_FILE) {
  console.log(`  stops and ways of ${routes.length} lines…`);
  const [english, georgian] = await Promise.all((['en', 'ka'] as const).map(locale => ask<Stop[]>(`/v2/stops?locale=${locale}`)));
  const inGeorgian = new Map(georgian!.map(stop => [stop.id, stop.name]));
  const known = new Map(english!.map(stop => [stop.id, stop]));

  const lines = await each(routes, async ({ id }) => {
    const path = `/v3/routes/${encodeURIComponent(id)}`;
    const [en, ka] = [await ask<{ patterns: Way[] }>(`${path}?locale=en`), await ask<{ patterns: Way[] }>(`${path}?locale=ka`)];
    const ways = [];
    for (const { patternSuffix, headsign } of en.patterns) {
      const listed = await ask<{ stop: Stop }[]>(`${path}/stops-of-patterns?patternSuffixes=${encodeURIComponent(patternSuffix)}&locale=en`);
      const stops = listed.map(({ stop }) => stop);
      for (const stop of stops) if (!known.has(stop.id)) known.set(stop.id, stop);
      const ids = stops.map(stop => stop.id);
      if (TO_KOJORI.has(`${id}/${patternSuffix}`) && !ids.includes(KOJORI_START)) ids.unshift(KOJORI_START);
      if (ids.length < 2) continue;
      const last = known.get(ids.at(-1)!)!;
      // Some ways have their English name in Georgian; where they end has one.
      const name: [string, string] = [
        GEORGIAN.test(headsign) ? last.name : headsign.trim(),
        ka.patterns.find(way => way.patternSuffix === patternSuffix)?.headsign.trim() ?? inGeorgian.get(last.id) ?? headsign,
      ];
      ways.push({ patternSuffix, name, ids });
    }
    return { id, ways };
  });

  const served = new Set(lines.flatMap(({ ways }) => ways.flatMap(({ ids }) => ids)));
  const names: [string, string][] = [];
  const nameAt = new Map<string, number>();
  function nameIndex(name: [string, string]) {
    const key = name.join('\n');
    if (!nameAt.has(key)) nameAt.set(key, names.push(name) - 1);
    return nameAt.get(key)!;
  }
  // Nothing leaves from a stop that no line calls at.
  const stops = [...known.values()].filter(({ id, lat, lon }) => served.has(id) && Number.isFinite(lat) && Number.isFinite(lon))
    .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const stopAt = new Map(stops.map(({ id }, index) => [id, index]));
  const file: NetworkFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    names,
    stops: stops.map(({ id, name, lat, lon }) => [
      id, nameIndex([name.trim(), (inGeorgian.get(id) ?? name).trim()]), Math.round(lat * 1e5), Math.round(lon * 1e5),
    ]),
    lines: lines.filter(({ ways }) => ways.length).map(({ id, ways }) => [
      id,
      ways.map(({ patternSuffix, name, ids }) => [patternSuffix, nameIndex(name), ids.flatMap(stop => stopAt.get(stop) ?? [])]),
    ]),
  };
  const ways = file.lines.flatMap(([, all]) => all).length;
  if (file.stops.length < LEAST.stops || ways < LEAST.ways) {
    throw new Error(`TTC listed only ${file.stops.length} stops and ${ways} ways; ${output} was not changed.`);
  }
  const text = JSON.stringify(file) + '\n';
  await Bun.write(output, text);
  console.log(`Saved ${file.stops.length} stops (${known.size - file.stops.length} without a line left out) and ${ways} ways of ${file.lines.length} lines: ${Math.round(Buffer.byteLength(text) / 1024)} KB, ${Math.round(Bun.gzipSync(text).length / 1024)} KB packed.`);
}

/** Whether the file is due for a refresh. */
export async function networkIsOld() {
  const file = Bun.file(NETWORK_FILE);
  if (!await file.exists()) return true;
  return Date.now() - Date.parse(((await file.json()) as NetworkFile).updatedAt) > OFTEN_ENOUGH_MS;
}
