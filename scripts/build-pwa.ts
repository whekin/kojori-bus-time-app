import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';

import { BAKED_AT, BAKED_SCHEDULES } from '../assets/ttc-baked';
import type { SiteTimetable } from '../src/services/site-timetable';

// Must match the `experiments.baseUrl` the export ran with (see web:build).
const base = (process.env.GZAAP_WEB_BASE_URL ?? '').replace(/\/+$/, '');
const client = resolve('dist/client');
const server = resolve('dist/server');
async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory()
    ? files(resolve(dir, entry.name)) : [resolve(dir, entry.name)]))).flat().sort();
}
const assets = (await files(client)).filter(file => !file.endsWith('.map') && !file.endsWith('/sw.js'));
// The two coarsest levels show the whole map in a few tiles, so they ship with the app shell; the rest load on demand.
const isLazyTile = (file: string) => /\/scene\/.*\/[2-9]_\d+_\d+\.[^/]*avif$/.test(file);
// Folders of the tiles that are not part of the build at all.
const folders = [...(await readFile('src/scene/tiles.generated.ts', 'utf8')).matchAll(/folder: '([^']+)'/g)].map(([, folder]) => folder);
const url = (file: string) => `${base}/${relative(client, file)}`;
const template = await readFile('scripts/service-worker.js', 'utf8');
const hash = createHash('sha256').update(template).update(base);
// Server output changes also invalidate the cached HTML documents.
for (const file of [...assets, ...await files(server)]) {
  hash.update(relative(resolve('dist'), file)).update(await readFile(file));
}
const worker = template.replace('__BUILD_ID__', hash.digest('hex').slice(0, 20))
  .replace('const BASE = __BASE__;', `const BASE = ${JSON.stringify(base)};`)
  .replace('const ASSETS = __PRECACHE_ASSETS__;', `const ASSETS = ${JSON.stringify(assets.filter(file => !isLazyTile(file)).map(url))};`)
  .replace('const MAP_FOLDERS = __MAP_FOLDERS__;', `const MAP_FOLDERS = ${JSON.stringify(folders)};`)
  .replace('new Set(__SCENE_TILES__)', `new Set(${JSON.stringify(assets.filter(isLazyTile).map(url))})`);
await writeFile(resolve(client, 'sw.js'), worker);
// For the phone apps when TTC does not answer them. Written last: the web app does not need it cached.
await writeFile(resolve(client, 'timetable.json'),
  JSON.stringify({ version: 1, bakedAt: BAKED_AT, schedules: BAKED_SCHEDULES } satisfies SiteTimetable));
console.log(`PWA ready under ${base || '/'}: ${assets.filter(file => !isLazyTile(file)).length} assets plus four app pages; ${assets.filter(isLazyTile).length} map tiles load on demand.`);
