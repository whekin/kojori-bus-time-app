// Downloads the map data the scene is built from: bun fetch.ts, then bun prep.ts.
// Streets, houses and woods come from OpenStreetMap (ODbL, needs visible credit);
// heights from the public Terrain Tiles set (Mapzen; SRTM data courtesy of the USGS).
import { mkdir } from 'node:fs/promises';
import { BAKED_POLYLINES, BAKED_STOPS } from '../../assets/ttc-baked';
import { TTC_API_KEY, TTC_BASE } from '../../src/services/ttc-endpoint';
import { BOX, DEM } from './extent.js';

const query = (box: string) => `[out:json][timeout:180][bbox:${box}];
(way[building];way[highway];way[landuse];way[natural];way[leisure];way[waterway];way[railway];way[aerialway];way[aeroway];
relation[building];relation[landuse];relation[natural];relation[waterway];relation[leisure];
nwr[historic];nwr[tourism];nwr[man_made];nwr[amenity~"place_of_worship|fountain|monastery|marketplace|theatre|school"];node[place];node[natural];node[railway];way[bridge];way[barrier=city_wall];nwr[name~"zeul|ზეულ|ioli|იოლი|dzo|უძო|farm|ფერმ",i];);
out body geom;`;
// The main server is often busy with queries this size, so a mirror stands by.
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
/** The map is asked for in pieces; one query over the whole city is refused. */
const PIECES = { across: 3, down: 3 };

async function ask(box: string) {
  for (let round = 0; round < 4; round++) for (const server of SERVERS) {
    const response = await fetch(server, { method: 'POST', body: new URLSearchParams({ data: query(box) }) }).catch(() => null);
    const body = response?.ok ? await response.text() : '';
    if (body.includes('"elements"') && !body.includes('"remark"')) return body;
    console.error(`${new URL(server).host} did not answer (${response?.status ?? 'no connection'})`);
    await Bun.sleep(15_000);
  }
  throw new Error('No Overpass server answered; run this again later, pieces already here are kept.');
}

await mkdir('data/dem', { recursive: true });
await mkdir('data/osm', { recursive: true });
const { across, down } = PIECES;
for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
  const at = (from: number, to: number, part: number) => (from + (to - from) * part).toFixed(4);
  const box = [
    at(BOX.south, BOX.north, j / down), at(BOX.west, BOX.east, i / across),
    at(BOX.south, BOX.north, (j + 1) / down), at(BOX.west, BOX.east, (i + 1) / across),
  ].join();
  const file = `data/osm/${box}.json`;
  if (await Bun.file(file).exists()) continue;
  await Bun.write(file, await ask(box));
  console.log('streets and houses', box);
  await Bun.sleep(5_000);
}

const heights: [number, number][] = [];
for (let x = DEM.x0; x <= DEM.x1; x++) for (let y = DEM.y0; y <= DEM.y1; y++) heights.push([x, y]);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let tile = heights.pop(); tile; tile = heights.pop()) {
    const [x, y] = tile;
    if (await Bun.file(`data/dem/${x}_${y}.png`).exists()) continue;
    const response = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/${x}/${y}.png`);
    if (!response.ok) throw new Error(`Height tile ${x}/${y}: ${response.status}`);
    await Bun.write(`data/dem/${x}_${y}.png`, response);
  }
}));

// Every stop in the city: the picture is sharpest around them.
const everywhere = await fetch(`${TTC_BASE}/v2/stops?locale=en`, { headers: { 'x-api-key': TTC_API_KEY } });
if (!everywhere.ok) throw new Error(`TTC stops: ${everywhere.status}`);
await Bun.write('data/stops.json', JSON.stringify(
  ((await everywhere.json()) as { lat: number; lon: number }[]).map(({ lat, lon }) => [lat, lon]),
));

function decode(encoded: string) {
  const points: [number, number][] = []; let at = 0, lat = 0, lon = 0;
  const next = () => { let shift = 0, value = 0, byte; do { byte = encoded.charCodeAt(at++) - 63; value |= (byte & 31) << shift; shift += 5; } while (byte >= 32); return value & 1 ? ~(value >> 1) : value >> 1; };
  while (at < encoded.length) { lat += next(); lon += next(); points.push([lat / 1e5, lon / 1e5]); }
  return points;
}
type Entry = { stop: { id: string; name: string; lat: number; lon: number } };
// TTC leaves out the real first stop towards Kojori; the other direction ends there.
const first = (BAKED_STOPS['380_toTbilisi'] as unknown as Entry[]).map(e => e.stop).find(s => s.id === '1:2994')!;
await Bun.write('data/routes.json', JSON.stringify(Object.fromEntries((['316_toKojori', '316_toTbilisi', '380_toKojori', '380_toTbilisi'] as const).map(key => {
  const stops = (BAKED_STOPS[key] as unknown as Entry[]).map(({ stop }) => ({ id: stop.id, n: stop.name, lat: stop.lat, lon: stop.lon }));
  if (key.endsWith('toKojori') && !stops.some(s => s.id === first.id)) stops.unshift({ id: first.id, n: first.name, lat: first.lat, lon: first.lon });
  return [key, { line: decode(BAKED_POLYLINES[key]), stops }];
}))));
