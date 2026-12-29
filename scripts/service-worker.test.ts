import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function worker(failInstall = false, existingCaches = ['gzaap-app-old', 'gzaap-app-test', 'unrelated-cache'], online = false) {
  const handlers: Record<string, (event: any) => void> = {};
  const notifications: { title: string; options: object }[] = [];
  const messages: unknown[] = [];
  let opened = true;
  const deleted: string[] = [];
  const cached: string[] = [];
  const reloaded: string[] = [];
  const tiles: Record<string, Map<string, string>> = {
    'gzaap-scene': new Map([['/app/assets/scene/3_0_0.old.avif', 'old tile']]),
    'gzaap-map': new Map([['/map/day-old/art/5_0_0.avif', 'old tile'], ['/map/day-new/art/5_0_0.avif', 'tile']]),
  };
  let skippedWaiting = false;
  const code = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
    .replace('__BUILD_ID__', 'test').replace('__BASE__;', '"/app";')
    .replace('__PRECACHE_ASSETS__;', '["/app/app.js"];')
    .replace('__MAP_FOLDERS__;', '["day-new"];').replace('MAP_LIMIT = 800', 'MAP_LIMIT = 2')
    .replace('new Set(__SCENE_TILES__)', 'new Set(["/app/assets/scene/3_1_2.hash.avif"])');
  runInNewContext(code, {
    URL,
    Request: class { constructor(public url: string) {} },
    self: {
      location: { origin: 'https://app.test' },
      skipWaiting: async () => { skippedWaiting = true; },
      registration: { showNotification: async (title: string, options: object) => { notifications.push({ title, options }); } },
      clients: {
        openWindow: async (url: string) => { messages.push(url); },
        claim: async () => {},
        matchAll: async () => !opened ? [] : [
          { url: 'https://app.test/app/explore', focus: async () => messages.push('focused'), postMessage: (message: unknown) => messages.push(message), navigate: async (url: string) => { reloaded.push(url); } },
        ],
      },
      addEventListener: (name: string, handler: any) => { handlers[name] = handler; },
    },
    caches: {
      open: async (name: string) => name in tiles ? {
        keys: async () => [...tiles[name]!.keys()].map(path => ({ url: `https://app.test${path}` })),
        match: async (path: string) => tiles[name]!.get(path),
        put: async (path: string, response: { body: string }) => { tiles[name]!.set(path, response.body); },
        delete: async (request: { url: string }) => tiles[name]!.delete(new URL(request.url).pathname),
      } : ({
        addAll: async (requests: { url: string }[]) => {
          if (failInstall) throw new Error('network unavailable');
          cached.push(...requests.map(request => request.url));
        },
        match: async (url: string) => `cached:${url}`,
      }),
      keys: async () => existingCaches,
      delete: async (name: string) => { deleted.push(name); },
    },
    fetch: (request: { url: string }) => {
      if (!online) throw new Error('offline');
      return { ok: true, body: `network:${request.url}`, clone: () => ({ body: `network:${request.url}` }) };
    },
  });
  async function lifecycle(name: string, event = {}) {
    let result: Promise<void> | undefined;
    handlers[name]({ ...event, waitUntil: (promise: Promise<void>) => { result = promise; } });
    await result;
  }
  const kept: Promise<void>[] = [];
  function request(path: string, mode = 'cors', method = 'GET') {
    let result: Promise<string> | undefined;
    handlers.fetch({ request: { url: new URL(path, 'https://app.test').href, mode, method },
      respondWith: (promise: Promise<string>) => { result = promise; }, waitUntil: (work: Promise<void>) => { kept.push(work); } });
    return result;
  }
  return { lifecycle, notifications, messages, closeWindow: () => { opened = false; }, request, cached, deleted, reloaded, tiles, settled: () => Promise.all(kept), skipped: () => skippedWaiting };
}

test('prepares every screen and lazy asset for offline startup', async () => {
  const app = worker();
  await app.lifecycle('install');
  expect(app.cached).toEqual(['/app/app.js', '/app', '/app/explore', '/app/timetable', '/app/settings']);
  expect(await app.request('/app/', 'navigate')).toBe('cached:/app');
  expect(await app.request('/app/timetable/?day=tomorrow', 'navigate')).toBe('cached:/app/timetable');
  expect(await app.request('/app/app.js')).toBe('cached:/app/app.js');
});

test('never intercepts live API data, external maps, mutations or unknown pages', () => {
  const app = worker();
  for (const path of ['/app/ttc?path=/v2/stops/1/arrival-times', 'https://tile.openstreetmap.org/1.png', '/app/unknown', '/', '/privacy']) {
    expect(app.request(path, 'navigate')).toBeUndefined();
  }
  expect(app.request('/app/app.js', 'cors', 'POST')).toBeUndefined();
});

test('failed installation discards its partial cache; activation preserves other apps', async () => {
  const failed = worker(true);
  await expect(failed.lifecycle('install')).rejects.toThrow('network unavailable');
  expect(failed.deleted).toEqual(['gzaap-app-test']);
  const app = worker();
  await app.lifecycle('activate');
  expect(app.deleted).toEqual(['gzaap-app-old']);
});

test('activation also clears the caches of the old worker that served the app at /', async () => {
  const app = worker(false, ['kojoring-shell-123', 'gzaap-app-test', 'unrelated-cache']);
  await app.lifecycle('activate');
  expect(app.deleted).toEqual(['kojoring-shell-123']);
});

test('a new build takes over once cached and reloads windows still on the old one', async () => {
  const app = worker();
  await app.lifecycle('install');
  expect(app.skipped()).toBe(true);
  await app.lifecycle('activate');
  // Reloads start only once activation has settled.
  expect(app.reloaded).toEqual([]);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(app.reloaded).toEqual(['https://app.test/app/explore']);
});

test('a failed install never takes over; a first install reloads nothing', async () => {
  const failed = worker(true);
  await expect(failed.lifecycle('install')).rejects.toThrow('network unavailable');
  expect(failed.skipped()).toBe(false);
  const first = worker(false, ['gzaap-app-test']);
  await first.lifecycle('activate');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(first.reloaded).toEqual([]);
});

test('the root worker retires the old app worker and reloads its windows from the network', async () => {
  const handlers: Record<string, (event: any) => void> = {};
  const deleted: string[] = [];
  const reloaded: string[] = [];
  let unregistered = false;
  let skippedWaiting = false;
  runInNewContext(readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8'), {
    self: {
      skipWaiting: () => { skippedWaiting = true; },
      registration: { unregister: async () => { unregistered = true; return true; } },
      clients: { matchAll: async () => [{ url: 'https://app.test/', navigate: async (url: string) => { reloaded.push(url); } }] },
      addEventListener: (name: string, handler: any) => { handlers[name] = handler; },
    },
    caches: {
      keys: async () => ['kojoring-shell-old', 'gzaap-app-current', 'unrelated-cache'],
      delete: async (name: string) => { deleted.push(name); },
    },
  });
  expect(handlers.fetch).toBeUndefined();
  handlers.install({});
  expect(skippedWaiting).toBe(true);
  let activation: Promise<void> | undefined;
  handlers.activate({ waitUntil: (promise: Promise<void>) => { activation = promise; } });
  await activation;
  expect(deleted).toEqual(['kojoring-shell-old']);
  expect(unregistered).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(reloaded).toEqual(['https://app.test/']);
});

test('keeps a map tile once seen and drops tiles the new build no longer has', async () => {
  const app = worker(false, [], true);
  const tile = '/app/assets/scene/3_1_2.hash.avif';
  await app.lifecycle('activate');
  expect([...app.tiles['gzaap-scene']!.keys()]).toEqual([]);
  expect([...app.tiles['gzaap-map']!.keys()]).toEqual(['/map/day-new/art/5_0_0.avif']);
  await app.request(tile);
  await app.settled();
  expect(app.tiles['gzaap-scene']!.get(tile)).toBe(`network:https://app.test${tile}`);
  expect(await app.request(tile)).toBe(`network:https://app.test${tile}`);
});

test('keeps only the latest of the tiles that are not part of the app', async () => {
  const app = worker(false, [], true);
  await app.lifecycle('activate');
  for (const tile of ['5_0_1', '5_0_2', '5_0_3']) {
    await app.request(`/map/day-new/art/${tile}.avif`);
    await app.settled();
  }
  expect([...app.tiles['gzaap-map']!.keys()]).toEqual(['/map/day-new/art/5_0_2.avif', '/map/day-new/art/5_0_3.avif']);
  expect(app.request('/map/day-old/art/5_0_0.avif')).toBeUndefined();
});

test('web push is never cached and renders only typed local copy, even without a page', async () => {
  const app = worker();
  for (const base of ['/v1/web-push', 'https://api.test/v1/web-push']) {
    expect(app.request(base + '/config')).toBeUndefined();
    for (const operation of ['follow', 'stop', 'status']) {
      expect(app.request(base + '/' + operation, 'cors', 'POST')).toBeUndefined();
    }
  }
  const alert = {
    version: 1, id: 'trip-a', route: '380', minutes: 8, stage: 10, arrivalAt: Date.parse('2026-12-28T11:42:00Z'),
    url: 'https://other.test', title: 'ignored',
  };
  for (const [lang, basis, body] of [['ka', 'live', 'TTC-ის პროგნოზი'], ['ru', 'typical', 'Обычное время'], ['en', 'timetable', 'Timetable']]) {
    await app.lifecycle('push', { data: { json: () => ({ ...alert, lang, basis }) } });
    const shown = app.notifications.at(-1)!;
    expect(shown.title.startsWith('380 · ≈ 8 ')).toBe(true);
    expect(app.messages.at(-1)).toEqual({ type: 'gzaap-reminder-finished', id: 'trip-a' });
    expect(shown.options).toEqual({ body: body + ' · 15:42', lang, data: { id: 'trip-a' }, tag: 'gzaap-trip-a', renotify: true, icon: '/app/icons/icon-192.png' });
  }
  for (const stage of [5, 10, 15, 20, 30, 45, 60]) {
    const count = app.messages.length;
    await app.lifecycle('push', { data: { json: () => ({ ...alert, stage, lang: 'ru', basis: 'live' }) } });
    expect(app.notifications.at(-1)?.title).toBe('380 · ≈ 8 мин');
    expect(app.messages.length).toBe(count + 1);
    expect(app.messages.at(-1)).toEqual({ type: 'gzaap-reminder-finished', id: 'trip-a' });
  }
  const count = app.messages.length;
  await app.lifecycle('push', { data: { json: () => ({ ...alert, stage: 2, lang: 'ru', basis: 'live' }) } });
  expect(app.notifications.at(-1)?.title).toBe('Gzaap');
  expect(app.messages.length).toBe(count);
  await app.lifecycle('push', { data: { json() { throw new Error('invalid'); } } });
  expect(app.notifications.at(-1)?.title).toBe('Gzaap');
});

test('notification click focuses an app or opens a local cold start, ignoring links from payload', async () => {
  const app = worker();
  const notification = { data: { id: 'trip-a', url: 'https://other.test' }, close() {} };
  await app.lifecycle('notificationclick', { notification });
  expect(app.messages).toEqual(['focused', { type: 'gzaap-reminder', id: 'trip-a' }]);
  app.closeWindow();
  await app.lifecycle('notificationclick', { notification });
  expect(app.messages.at(-1)).toBe('https://app.test/app/#reminder=trip-a');
});
