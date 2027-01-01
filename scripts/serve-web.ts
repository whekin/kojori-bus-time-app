import { createRequestHandler } from 'expo-server/adapter/bun';
import { resolve, sep } from 'node:path';

// The app is exported with `experiments.baseUrl` = BASE, so its own routes and
// files are addressed without the prefix inside dist/. The landing page in
// dist/site owns everything else.
const BASE = '/app';
const DEMO = '/demo';
const client = resolve('dist/client');
const site = resolve('dist/site');
const demo = resolve('dist/demo');
// The demo in the phone on the landing page. It lives outside BASE, so no worker of the app ever sees it, and `sandbox`
// takes the site's origin away from it, also when it is opened by itself: it cannot reach the storage, the worker or
// the permissions of the real app. It may load its own files and the map, and connect to nothing.
const DEMO_HEADERS = {
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=(), display-capture=(), clipboard-read=(), clipboard-write=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
};
// Some WebKit versions cannot resolve 'self' for resources inside a sandboxed frame.
// TLS ends at the reverse proxy. Use the public HTTPS origin and allow local test servers on their own ports.
function demoPolicy(url: URL) {
  const source = url.hostname === 'gzaap.whekin.dev' ? 'https://gzaap.whekin.dev'
    : ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? url.origin : "'self'";
  return [
    'sandbox allow-scripts', "default-src 'none'", `script-src ${source}`, `style-src ${source} 'unsafe-inline'`, `img-src ${source} data:`,
    `font-src ${source}`, "connect-src 'none'", "worker-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'",
  ].join('; ');
}
// Every file but the page has a hash of its content in its name.
const DEMO_FILE = /^\/(?:_expo|assets)\/.+[.-][0-9a-f]{32}\.[a-z0-9]+$/;
// Map tiles that are not in the app. They are too many for the image, so they come from a volume (docs/pwa-deployment.md).
const map = resolve(process.env.MAP_DIR ?? 'scripts/miniature/out/map');
const MAP_TILE = /^\/map(\/[a-z0-9-]+-[0-9a-f]{10}\/(?:art|front)\/\d_\d+_\d+\.avif)$/;
const handler = createRequestHandler({ build: resolve('dist/server') });

// Where the app lived before it moved under BASE; old links and bookmarks.
const LEGACY_APP_PAGES = new Set(['/explore', '/timetable', '/settings']);

function staticFile(root: string, pathname: string) {
  if (pathname.endsWith('/')) return null;
  const path = resolve(root, '.' + pathname);
  return path === root || path.startsWith(root + sep) ? Bun.file(path) : null;
}

async function serveFile(root: string, pathname: string, headers: Record<string, string> = {}) {
  const file = staticFile(root, pathname);
  if (!file || !(await file.exists())) return null;
  return new Response(file, { headers: { 'Cache-Control': 'no-cache', ...headers } });
}

function forwardToApp(request: Request, url: URL, pathname: string) {
  url.pathname = pathname;
  return handler(new Request(url, request));
}

async function serveDemo(pathname: string, url: URL) {
  if (pathname === '/') return await serveFile(demo, '/index.html', {
    ...DEMO_HEADERS, 'Content-Security-Policy': demoPolicy(url),
  }) ?? new Response('Not found', { status: 404 });
  // Letters are always asked for with CORS, and a page without an origin is nobody's. These are public files.
  const file = DEMO_FILE.test(pathname) && await serveFile(demo, pathname, {
    'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff',
  });
  return file || new Response('Not found', { status: 404 });
}

async function serveSite(pathname: string) {
  // `/privacy` and `/privacy/` both serve site/privacy/index.html.
  const page = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  return await serveFile(site, page)
    ?? (pathname.includes('.') ? null : await serveFile(site, `${pathname}/index.html`))
    ?? await serveFile(site, '/404.html').then(response => response && new Response(response.body, {
      status: 404, headers: response.headers,
    }))
    ?? new Response('Not found', { status: 404 });
}

const server = Bun.serve({
  port: Number(process.env.PORT ?? 8081),
  async fetch(request) {
    const url = new URL(request.url);
    let pathname: string;
    try { pathname = decodeURIComponent(url.pathname); }
    catch { return new Response('Bad request', { status: 400 }); }

    if (pathname.startsWith('/map/')) {
      // The folder name is a hash of what is in it, so a tile never changes under its address.
      const tile = MAP_TILE.exec(pathname)?.[1];
      return (tile && await serveFile(map, tile, { 'Cache-Control': 'public, max-age=31536000, immutable' }))
        || new Response('Not found', { status: 404 });
    }

    if (pathname === DEMO) return new Response(null, { status: 301, headers: { Location: `${DEMO}/${url.search}` } });
    if (pathname.startsWith(DEMO + '/')) return serveDemo(pathname.slice(DEMO.length), url);

    if (pathname === BASE || pathname.startsWith(BASE + '/')) {
      const inner = pathname.slice(BASE.length) || '/';
      if (inner === '/sw.js') {
        return await serveFile(client, inner, { 'Content-Type': 'application/javascript' }) ?? handler(request);
      }
      if (inner === '/manifest.webmanifest') {
        return await serveFile(client, inner, { 'Content-Type': 'application/manifest+json' }) ?? handler(request);
      }
      return await serveFile(client, inner) ?? forwardToApp(request, url, url.pathname.slice(BASE.length) || '/');
    }

    // Web builds cached before the move still call the proxy at the root.
    if (pathname === '/ttc') return forwardToApp(request, url, '/ttc');
    if (LEGACY_APP_PAGES.has(pathname.replace(/\/$/, ''))) {
      // Relative, so the redirect keeps the scheme the proxy in front of us serves (HTTPS).
      return new Response(null, {
        status: 301,
        headers: { Location: `${BASE}${pathname.replace(/\/$/, '')}${url.search}` },
      });
    }
    if (pathname === '/sw.js') {
      // Replaces the worker that used to serve the app at `/` (see site/sw.js).
      return await serveFile(site, pathname, { 'Content-Type': 'application/javascript' })
        ?? new Response('Not found', { status: 404 });
    }
    return serveSite(pathname);
  },
});
console.log(`Web app: ${server.url}`);
