/* Build placeholders are replaced by build-pwa.ts. Never cache API responses. */
/* global __PRECACHE_ASSETS__, __SCENE_TILES__, __MAP_FOLDERS__, __BASE__ */
const CACHE = 'gzaap-app-__BUILD_ID__';
const BASE = __BASE__;
const ASSETS = __PRECACHE_ASSETS__;
// Map artwork is too big to fetch upfront: each tile is kept once it has been
// seen. Names carry a content hash, so tiles outlive builds that keep them.
const SCENE_CACHE = 'gzaap-scene';
const SCENE_TILES = new Set(__SCENE_TILES__);
// Tiles that are not part of the app live in folders named by their content.
// There are thousands, so only the latest ones stay.
const MAP_CACHE = 'gzaap-map';
const MAP_FOLDERS = __MAP_FOLDERS__;
const MAP_LIMIT = 800;
const isMapTile = pathname => MAP_FOLDERS.some(folder => pathname.startsWith(`/map/${folder}/`));
// Document keys are normalized without a trailing slash: `/app/` → `/app`.
const PAGES = ['', '/explore', '/timetable', '/settings'].map(page => BASE + page || '/');
// Caches from this worker's earlier builds, and from the old root-scoped
// worker that served the app at `/` before it moved under BASE.
const OWNED_CACHES = ['gzaap-app-', 'kojoring-shell-'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Include lazy chunks, fonts and documents, not just the first screen.
      await cache.addAll([...ASSETS, ...PAGES].map(url => new Request(url, { cache: 'reload' })));
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // Take over as soon as the new build is fully cached. Waiting for every
    // window to close meant a Home Screen app, which iOS rarely terminates,
    // could stay on an old build for days.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  const activation = (async () => {
    let replacedBuild = false;
    for (const name of await caches.keys()) {
      if (OWNED_CACHES.some(prefix => name.startsWith(prefix)) && name !== CACHE) {
        await caches.delete(name);
        replacedBuild = true;
      }
    }
    const scene = await caches.open(SCENE_CACHE);
    for (const request of await scene.keys()) {
      if (!SCENE_TILES.has(new URL(request.url).pathname)) await scene.delete(request);
    }
    const map = await caches.open(MAP_CACHE);
    for (const request of await map.keys()) {
      if (!isMapTile(new URL(request.url).pathname)) await map.delete(request);
    }
    await self.clients.claim();
    return replacedBuild;
  })();
  event.waitUntil(activation);
  // Open windows still run the previous build's scripts, whose lazy chunks
  // are gone from the new cache and the server, so they reload onto this
  // build; trips and settings live in storage. This must run after
  // activation settles: fetches wait for an activating worker, so a reload
  // awaited inside waitUntil would deadlock the page on "Loading".
  // A first install has nothing stale to replace and leaves the page alone.
  void activation.then(async replacedBuild => {
    if (!replacedBuild) return;
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      client.navigate(client.url).catch(() => {});
    }
  });
});

/** Answers from a cache, or from the network and keeps the answer. Over the limit the oldest ones go. */
async function seenOnce(event, name, limit = Infinity) {
  const { request } = event;
  const { pathname } = new URL(request.url);
  const cache = await caches.open(name);
  const kept = await cache.match(pathname);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil((async () => {
      await cache.put(pathname, copy);
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(keys.length - limit, 0))) await cache.delete(old);
    })());
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (SCENE_TILES.has(url.pathname)) {
    event.respondWith(seenOnce(event, SCENE_CACHE));
    return;
  }
  if (isMapTile(url.pathname)) {
    event.respondWith(seenOnce(event, MAP_CACHE, MAP_LIMIT));
    return;
  }
  const pathname = url.pathname.replace(/\/$/, '') || '/';
  const isPage = request.mode === 'navigate' && PAGES.includes(pathname);
  if (!isPage && !ASSETS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(isPage ? pathname : url.pathname)) ?? fetch(request);
  })());
});
