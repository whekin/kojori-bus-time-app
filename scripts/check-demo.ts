/**
 * Smoke test of the demo on the landing page, on a real build and in Chrome. See docs/pwa-deployment.md.
 *
 *   bun run web:build && bun scripts/check-demo.ts
 *
 * The site is served by scripts/serve-web.ts behind a counting proxy on loopback. Nothing leaves the machine: Chrome
 * resolves no other name, the server has no way out, and questions to TTC are refused before they reach it.
 * DEMO_SHOTS=<folder> saves screenshots; MAP_DIR=<folder> gives them the sharp tiles of the map.
 */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readyKojoriTrips } from '../src/transit/legacy';
import { chromium, webkit, type BrowserContextOptions, type FrameLocator, type Locator, type Page } from './miniature/node_modules/playwright-core';

const NOWHERE = 'http://127.0.0.1:9';
const shots = process.env.DEMO_SHOTS && resolve(process.env.DEMO_SHOTS);
if (shots) await mkdir(shots, { recursive: true });

/* ---------- The site, and who asks it for what ---------- */
const free = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
const port = free.port!;
await free.stop(true);
const site = Bun.spawn(['bun', 'scripts/serve-web.ts'], {
  env: { ...process.env, PORT: String(port), NODE_ENV: 'production', HTTP_PROXY: NOWHERE, HTTPS_PROXY: NOWHERE, NO_PROXY: '127.0.0.1,localhost' },
  stdout: 'ignore', stderr: 'inherit',
});
const inner = `http://127.0.0.1:${port}`;
for (let tries = 0; !(await fetch(`${inner}/robots.txt`).then(answer => answer.ok, () => false)); tries++) {
  assert(tries < 100, 'The site did not start');
  await Bun.sleep(50);
}
/** A worker left from the time when the app lived at `/`, greedier than it ever was: it answers every page but the landing one. */
const OLD_WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.url.includes('/demo/')) event.respondWith(new Response('<title>Old app</title>OLD APP', { headers: { 'Content-Type': 'text/html' } }));
});`;
type Asked = { path: string; referer: string | null };
// The bundled route catalogue is named ttc-network-<hash>.js. Only the proxy endpoint reaches TTC.
const asksTtc = (path: string) => /\/ttc(?:\?|$)/.test(path);
function serve({ broken = false } = {}) {
  const asked: Asked[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1', port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      asked.push({ path: url.pathname + url.search, referer: request.headers.get('referer') });
      if (asksTtc(url.pathname)) return new Response('', { status: 503 });
      if (url.pathname === '/old-worker.js') return new Response(OLD_WORKER, { headers: { 'Content-Type': 'text/javascript' } });
      if (broken && url.pathname.startsWith('/demo/')) return new Response('', { status: 502 });
      const answer = await fetch(inner + url.pathname + url.search, { headers: { host: url.host, accept: request.headers.get('accept') ?? '*/*' }, redirect: 'manual' });
      return new Response(answer.body, { status: answer.status, headers: answer.headers });
    },
  });
  return { origin: server.url.origin, asked, stop: () => server.stop(true) };
}

// A sandboxed page runs in a process of its own, where Playwright cannot pretend a density; it comes from the browser.
const BLOCKED = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chrome', args: BLOCKED });
const DESKTOP = { viewport: { width: 1280, height: 860 }, locale: 'en-GB' } satisfies BrowserContextOptions;
const PHONE = { viewport: { width: 390, height: 844 }, locale: 'en-GB', isMobile: true, hasTouch: true } satisfies BrowserContextOptions;

async function open(origin: string, path: string, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const outside = new Set<string>(), errors: string[] = [];
  context.on('request', request => { if (!request.url().startsWith(origin) && !/^(data|blob):/.test(request.url())) outside.add(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  if (path) await page.goto(origin + path);
  return { context, page, outside, errors, demo: page.frameLocator('#demo iframe') };
}
const running = (page: Page) => page.locator('#demo.running').waitFor({ timeout: 30_000 });
/** The landing page counts its visits by itself. The demo adds nothing to that. */
const onlyCounter = (outside: Set<string>) => assert.deepEqual([...outside], ['https://stats.whekin.dev/script.js']);
const tab = (demo: FrameLocator, index: number) => demo.getByRole('tab').nth(index);
const text = (locator: Locator) => locator.innerText().then(words => words.replace(/\s+/g, ' ').trim());
/** A press where the thing really is on the page: Playwright knows nothing of the phone's scale. */
async function press(page: Page, thing: Locator, down = 0.5) {
  await thing.waitFor();
  await thing.evaluate(node => node.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
  let last = '';
  // Until it stands still: tabs and sheets slide in.
  for (let tries = 0; tries < 20; tries++) {
    const now = JSON.stringify(await thing.evaluate(node => { const { x, y } = node.getBoundingClientRect(); return [x, y]; }));
    if (now === last) break;
    last = now;
    await Bun.sleep(120);
  }
  const at = await thing.evaluate((node, part) => { const { x, y, width, height } = node.getBoundingClientRect(); return { x: x + width / 2, y: y + height * part, page: innerWidth }; }, down);
  const phone = (await page.locator('#demo iframe').boundingBox())!;
  const scale = phone.width / at.page;
  await page.mouse.click(phone.x + at.x * scale, phone.y + at.y * scale);
}
async function until(what: string, holds: () => Promise<boolean>) {
  for (let tries = 0; !(await holds()); tries++) {
    assert(tries < 60, what);
    await Bun.sleep(200);
  }
}

/* ---------- Checks ---------- */
/** A rider's own app on the same address: nothing of it may change, or be seen. */
async function apart() {
  const { origin, asked, stop } = serve();
  const { context, page, outside, errors, demo } = await open(origin, '/privacy/', { ...DESKTOP, permissions: ['geolocation', 'notifications'], geolocation: { latitude: 41.7, longitude: 44.8 } });
  const { toKojori } = readyKojoriTrips();
  await page.evaluate(trip => {
    localStorage.setItem('@kojori_settings_v2', JSON.stringify({ language: 'ka', colorSource: 'coal', themeMode: 'dark', shareUsageCount: false, launchBehavior: 'remember' }));
    localStorage.setItem('@kojori_favorites_v1', JSON.stringify({ version: 2, favorites: [{ ...trip, title: 'My own trip' }], selectedId: trip.id }));
    localStorage.setItem('@gzaap_hints_v1', JSON.stringify({ told: ['back', 'stop', 'usual', 'widget', 'follow', 'news', 'install'], days: [] }));
    localStorage.setItem('gzaap-push-token-of-a-rider', 'secret');
  }, toKojori);
  await page.goto(`${origin}/app/`);
  await page.getByText('My own trip').first().waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await navigator.serviceWorker.register('/old-worker.js', { scope: '/' });
  });
  await page.goto('about:blank');
  await page.goto(`${origin}/privacy/`);
  await until('The old worker holds the site', () => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/old-worker.js') ?? false));
  const kept = () => page.evaluate(async () => ({
    storage: JSON.stringify(Object.entries(localStorage).sort()),
    caches: JSON.stringify(await Promise.all((await caches.keys()).sort().map(async name => [name, (await (await caches.open(name)).keys()).length]))),
    databases: JSON.stringify(await indexedDB.databases()),
    workers: JSON.stringify((await navigator.serviceWorker.getRegistrations()).map(({ scope, active }) => [scope, active?.scriptURL]).sort()),
    cookies: document.cookie,
  }));
  const before = await kept();
  assert.equal(JSON.parse(before.workers).length, 2);

  const start = asked.length;
  await page.goto(`${origin}/`);
  await running(page);
  await demo.getByTestId('demo-mark').waitFor();
  const steps = await page.evaluate(() => history.length);
  const frame = page.frames().find(item => item.parentFrame() != null)!;
  const locks = await frame.evaluate(async () => {
    const refused = async (what: () => unknown) => { try { await what(); return false; } catch { return true; } };
    return {
      origin: self.origin,
      storage: await refused(() => localStorage.length),
      session: await refused(() => sessionStorage.length),
      databases: await refused(() => new Promise((done, fail) => { const asked = indexedDB.open('x'); asked.onsuccess = done; asked.onerror = fail; })),
      caches: await refused(() => caches.keys()),
      worker: await refused(() => navigator.serviceWorker.register('/app/sw.js')),
      cookies: await refused(() => document.cookie),
      app: await refused(() => fetch('/app/')),
      ttc: await refused(() => fetch('/app/ttc?path=%2Fv3%2Froutes')),
      backend: await refused(() => fetch('https://gzaap-api.whekin.dev/health')),
      page: await refused(() => parent.document.title),
      place: await refused(() => new Promise((done, fail) => navigator.geolocation.getCurrentPosition(done, fail))),
      notifications: typeof Notification === 'undefined' || Notification.permission !== 'granted',
      popup: window.open('/app/') === null,
    };
  });
  const { origin: its, ...rest } = locks;
  assert.equal(its, 'null');
  assert.deepEqual(Object.entries(rest).filter(([, locked]) => !locked), []);

  // Everything there is to press, so that whatever would write has written.
  await press(page, demo.getByTestId('boarding-direction-toggle').first());
  await press(page, tab(demo, 2));
  await press(page, demo.getByTestId('theme-river'));
  await press(page, tab(demo, 1));
  await press(page, demo.getByTestId('timetable-stop'));
  await press(page, tab(demo, 0));
  await Bun.sleep(1500);
  assert.equal(await page.evaluate(() => history.length), steps, 'The demo left steps in the history of the page');
  assert.equal(page.url(), `${origin}/`);
  assert.deepEqual(await kept(), before);
  const fromDemo = asked.slice(start).filter(({ path }) => !/^\/(img|fonts|styles\.css|landing\.js|sw\.js|favicon|$)/.test(path));
  assert.deepEqual(fromDemo.filter(({ path }) => !/^\/(demo|map)\/|^\/old-worker\.js$|^\/app\/(manifest\.webmanifest|icons\/)/.test(path)), []);
  assert(fromDemo.some(({ path }) => path === '/demo/?lang=en'));
  // The address of the page says enough about a visitor already.
  assert(fromDemo.filter(({ path }) => /^\/demo\/(_expo|assets)/.test(path)).every(({ referer }) => !referer));
  await page.goBack();
  assert.equal(new URL(page.url()).pathname, '/privacy/');

  // The app of the rider is as it was, and the demo is nowhere in it.
  for (const path of ['/app/', '/app/?lang=ru&demo=1#demo', '/app/timetable']) {
    await page.goto('about:blank');
    await page.goto(origin + path);
    await page.getByText('My own trip').first().waitFor();
    assert.equal(await page.getByTestId('demo-mark').count(), 0);
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL), `${origin}/app/sw.js`);
  }
  assert.equal(JSON.parse((await page.evaluate(() => localStorage.getItem('@kojori_settings_v2')))!).colorSource, 'coal');
  const worker = await fetch(`${origin}/app/sw.js`).then(answer => answer.text());
  assert(!worker.includes('/demo/'), 'The app keeps the demo for offline use');
  assert.equal((await fetch(`${origin}/app/demo/`, { redirect: 'manual' })).status, 404);
  assert.equal(outside.has('https://stats.whekin.dev/script.js'), true);
  assert.deepEqual([...outside].filter(address => !/stats\.whekin\.dev|gzaap-api\.whekin\.dev|gzaap\.whekin\.dev\/map/.test(address)), []);
  assert.deepEqual(errors, []);
  await context.close();
  await stop();
}

/** What a visitor with a mouse does. */
async function mouse() {
  const { origin, asked, stop } = serve();
  const { context, page, outside, errors, demo } = await open(origin, '/ru/', { ...DESKTOP, colorScheme: 'dark' });
  assert(await page.locator('.hero-phone img').isVisible(), 'The picture stands there meanwhile');
  assert.equal(await page.locator('#demo-start').isVisible(), false);
  await page.locator('#demo').evaluate(node => Promise.all(node.getAnimations().map(({ finished }) => finished)));
  const size = await page.locator('#demo').boundingBox();
  await running(page);
  assert.deepEqual(await page.locator('#demo').boundingBox(), size, 'The page jumped');
  assert.match(await text(demo.getByTestId('demo-mark')), /^Демо/);

  // The first bus is a few minutes away and drives.
  const next = demo.getByTestId('next-bus');
  assert.match(await text(next), /380 .*\b[2-4] мин/);
  const place = () => demo.locator('img[src*="evening-bus"]').first().evaluate(image => {
    const { x, y } = image.parentElement!.parentElement!.parentElement!.getBoundingClientRect();
    return [x, y] as const;
  });
  const [x, y] = await place();
  await until('The bus does not drive', async () => { const now = await place(); return Math.hypot(now[0] - x, now[1] - y) > 4; });

  // A wheel over the phone is for the page.
  const frame = (await page.locator('#demo iframe').boundingBox())!;
  await page.mouse.move(frame.x + 150, frame.y + 150);
  await page.mouse.wheel(0, 300);
  await until('The page does not scroll over the phone', () => page.evaluate(() => scrollY > 100));
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));

  // Another stop, and back.
  await press(page, demo.getByRole('button', { name: 'Следующая остановка' }));
  await demo.locator('[data-testid^="looking-stop-"]').waitFor();
  await until('No bus at the other stop', async () => /\d+ мин|\d\d:\d\d/.test(await text(next)));
  await press(page, demo.getByTestId('scene-board-here'));
  await demo.locator('[data-testid^="active-boarding-stop-"]:not([data-testid$=":3078"])').waitFor();

  // Where to get off: by number, then the lines that go there have buses too.
  await press(page, demo.getByTestId('exit-choose').first());
  await demo.getByTestId('exit-search').fill('3639');
  await press(page, demo.getByTestId('exit-on-map'));
  await demo.getByTestId('exit-map').waitFor();
  assert(await demo.getByTestId('demo-mark').isVisible(), 'The mark is covered');
  // A sign is pressed by its foot, and the map may still be flying there.
  await until('The stop on the map cannot be pressed', async () => {
    await press(page, demo.getByTestId('exit-map').getByRole('button', { name: /, #3639$/ }).first(), 0.75);
    return demo.getByTestId('exit-take').waitFor({ timeout: 1000 }).then(() => true, () => false);
  });
  await press(page, demo.getByTestId('exit-take'));
  await demo.getByTestId('exit-clear').first().waitFor();
  await until('No bus to the exit', async () => /\d+ мин|\d\d:\d\d/.test(await text(next)));

  // The other way round.
  await press(page, demo.getByTestId('boarding-direction-toggle').first());
  await demo.getByRole('button', { name: 'Коджори', exact: true }).first().waitFor();
  await until('No bus the other way', async () => /\d+ мин|\d\d:\d\d/.test(await text(next)));

  await press(page, tab(demo, 1));
  await demo.getByTestId('timetable-stop').waitFor();
  // The hours of the day and the minutes of its buses, as they are written: ":10".
  await until('The timetable is empty', async () => await demo.getByText(/^:\d\d$/).count() > 20);
  if (shots) await page.screenshot({ path: `${shots}/desktop-ru-dark-timetable.png` });

  await press(page, tab(demo, 2));
  const ground = () => demo.getByTestId('demo-settings').evaluate(node => getComputedStyle(node).backgroundColor);
  const evening = await ground();
  await press(page, demo.getByRole('button', { name: 'Светлая' }));
  await until('It does not get light', async () => await ground() !== evening);
  const day = await ground();
  await press(page, demo.getByTestId('theme-saperavi'));
  await until('The theme does not change', async () => await ground() !== day);
  assert.equal(await demo.locator('a[href], [role="link"]').count(), 0, 'Something leads out of the demo');

  // Closed by hand it stays closed, and starts anew when asked.
  await page.locator('#demo-stop').click();
  assert.equal(await page.locator('#demo iframe').count(), 0);
  await page.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }));
  await Bun.sleep(300);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await Bun.sleep(700);
  assert.equal(await page.locator('#demo iframe').count(), 0);
  // Only the demo's own window is believed.
  await page.evaluate(() => { postMessage('gzaap-demo:ready', '*'); });
  await Bun.sleep(200);
  assert.equal(await page.locator('#demo.running').count(), 0);
  await page.locator('#demo-start').click();
  await running(page);
  // It remembers nothing of the last time.
  await demo.getByTestId('active-boarding-stop-1:3078').waitFor();
  assert(!asked.some(({ path }) => asksTtc(path)));
  onlyCounter(outside);
  assert.deepEqual(errors, []);
  await context.close();
  await stop();
}

/** A finger: nothing heavy until asked, real touches, and a way out. */
async function finger() {
  const { origin, asked, stop } = serve();
  const { context, page, outside, errors, demo } = await open(origin, '/ka/', { ...PHONE, colorScheme: 'light' });
  await page.locator('#demo').scrollIntoViewIfNeeded();
  await Bun.sleep(1500);
  assert(!asked.some(({ path }) => path.startsWith('/demo')), 'The demo was loaded unasked');
  const start = page.locator('#demo-start');
  assert.equal(await text(start), 'სცადე');
  if (shots) await page.screenshot({ path: `${shots}/phone-ka-light-before.png` });
  await start.tap();
  await running(page);
  assert.match(await text(demo.getByTestId('demo-mark')), /^დემო/);

  const touch = await context.newCDPSession(page);
  async function swipe(from: [number, number], to: [number, number]) {
    const at = (part: number) => [{ x: from[0] + (to[0] - from[0]) * part, y: from[1] + (to[1] - from[1]) * part }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let step = 1; step <= 12; step++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 12) });
      await Bun.sleep(16);
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await page.locator('.hero-phone').evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await Bun.sleep(300);
  const box = (await page.locator('#demo iframe').boundingBox())!;
  const scrolled = await page.evaluate(() => scrollY);
  // On the map a finger moves the map and not the page.
  const sign = demo.locator('img[src*="day-sign"]').first();
  const stood = (await sign.boundingBox())!;
  await swipe([box.x + 150, box.y + 210], [box.x + 60, box.y + 170]);
  await until('The map does not follow the finger', async () => Math.abs(((await sign.boundingBox())?.x ?? -999) - stood.x) > 20);
  assert.equal(await page.evaluate(() => scrollY), scrolled);
  // Beside the phone it scrolls the page.
  await swipe([12, 600], [12, 300]);
  await until('The page does not scroll beside the phone', () => page.evaluate(from => scrollY > from + 80, scrolled));
  await page.locator('#demo-stop').scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: `${shots}/phone-ka-light-running.png` });
  await page.locator('#demo-stop').tap();
  assert.equal(await page.locator('#demo iframe').count(), 0);
  await start.tap();
  await running(page);
  onlyCounter(outside);
  assert.deepEqual(errors, []);
  await context.close();
  await stop();
}

/** At night, years after the timetable in the app has run out. */
async function late() {
  const { origin, stop } = serve();
  const { context, page, demo } = await open(origin, '', { ...DESKTOP, timezoneId: 'America/New_York' });
  await context.clock.install({ time: Date.parse('2031-07-06T03:20:10+04:00') });
  await page.goto(`${origin}/`);
  await running(page);
  assert.match(await text(demo.getByTestId('next-bus')), /380 .*\b[2-4] min/);
  assert.equal(await demo.getByTestId('ttc-status').count(), 0, 'The app says that its data is old');
  // An hour goes by: there is always a next bus with minutes, and never a word about missing or unconfirmed ones.
  for (let quarter = 0; quarter < 4; quarter++) {
    await context.clock.runFor(15 * 60_000);
    await until('No next bus', async () => /\d+ min|now/i.test(await text(demo.getByTestId('next-bus'))));
    assert.equal(await demo.getByTestId('overdue-notice').count(), 0);
    assert.equal(await demo.getByTestId('ttc-status').count(), 0);
  }
  await context.close();
  await stop();
}

/** Whatever happens to the demo, the picture and the way to the app stay. */
async function without() {
  const good = serve(), bad = serve({ broken: true });
  const usable = async (page: Page) => {
    assert(await page.locator('.hero-phone img').isVisible());
    assert.equal(await page.locator('.cta a.primary').getAttribute('href'), '/app/');
    assert.equal(await page.locator('#demo iframe').count(), 0);
  };
  const broken = await open(bad.origin, '', DESKTOP);
  await broken.context.clock.install();
  await broken.page.goto(`${bad.origin}/`);
  await broken.page.locator('#demo iframe').waitFor({ state: 'attached' });
  const hide = (hidden: boolean) => broken.page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  await broken.context.clock.runFor(26_000);
  assert.equal(await broken.page.locator('#demo iframe').count(), 1, 'A background tab must not time out');
  await hide(false);
  await broken.context.clock.runFor(26_000);
  await broken.page.getByText("The demo didn't start").waitFor();
  await usable(broken.page);
  assert(await broken.page.locator('#demo-start').isVisible(), 'It can be tried again');

  const script = await open(good.origin, '/', { ...DESKTOP, javaScriptEnabled: false });
  await usable(script.page);
  assert.equal(await script.page.locator('#demo-start').isVisible(), false);

  const calm = await open(good.origin, '/', { ...DESKTOP, reducedMotion: 'reduce' });
  await Bun.sleep(1200);
  await usable(calm.page);
  assert(await calm.page.locator('#demo-start').isVisible());
  assert(!good.asked.some(({ path }) => path.startsWith('/demo')));

  // Far from the phone for a while, the app lets go of its memory, and is there again on the way back.
  const away = await open(good.origin, '', DESKTOP);
  await away.context.clock.install();
  await away.page.goto(`${good.origin}/`);
  await running(away.page);
  await away.page.evaluate(() => scrollTo({ top: 4000, behavior: 'instant' }));
  await Bun.sleep(300);
  await away.context.clock.runFor(46_000);
  assert.equal(await away.page.locator('#demo iframe').count(), 0);
  await away.page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await running(away.page);

  await Promise.all([broken, script, calm, away].map(({ context }) => context.close()));

  // Opened by itself it says what it is, and is locked all the same.
  const alone = await open(good.origin, '/demo/', { ...DESKTOP, locale: 'ru-RU' });
  await alone.page.getByTestId('demo-mark').waitFor();
  assert.match(await alone.page.title(), /Демо/);
  assert.equal(await alone.page.evaluate(() => self.origin), 'null');
  assert.equal(await alone.page.getByTestId('take-along').count(), 0, 'It offers a code for a phone');
  if (shots) await alone.page.screenshot({ path: `${shots}/alone-ru.png` });
  assert.equal(alone.outside.size, 0);
  await alone.context.close();
  const { headers } = await fetch(`${good.origin}/demo/`);
  assert.match(headers.get('content-security-policy') ?? '', /^sandbox allow-scripts; default-src 'none'.*connect-src 'none'/);
  const upstream = await fetch(inner + '/demo/', { headers: { host: 'gzaap.whekin.dev' } });
  const policy = upstream.headers.get('content-security-policy') ?? '';
  for (const type of ['script', 'style', 'img', 'font']) assert(policy.includes(`${type}-src https://gzaap.whekin.dev`));
  assert(!policy.includes('allow-same-origin'));
  for (const path of ['/demo/index.html', '/demo/../app/', '/demo/assets/', '/demo/nothing.js']) {
    const answer = await fetch(good.origin + path);
    assert(!(answer.ok && path.startsWith('/demo/') && !path.includes('..')), `${path} is served`);
  }
  await Promise.all([good.stop(), bad.stop()]);
}

/** WebKit can load the demo by itself yet block its scripts when framed. Test the actual iframe. */
async function safari() {
  const core = process.env.DEMO_WEBKIT_CORE;
  const driver: typeof webkit = core ? (await import(resolve(core, 'index.mjs'))).webkit : webkit;
  const engine = await driver.launch({ executablePath: process.env.DEMO_WEBKIT });
  const { origin, stop, asked } = serve();
  try {
    for (const [lang, options] of [['ru', DESKTOP], ['ka', PHONE]] as const) {
      const context = await engine.newContext(options);
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await Promise.race([
        context.newPage(),
        Bun.sleep(15_000).then(() => { throw new Error('WebKit could not open a page. Check the playwright-core version for this build.'); }),
      ]);
      await page.goto(`${origin}/${lang}/`);
      if (options === PHONE) await page.locator('#demo-start').tap();
      await running(page);
      const demo = page.frameLocator('#demo iframe');
      await demo.getByTestId('next-bus').waitFor({ timeout: 12_000 });
      assert.equal(await demo.locator('html').getAttribute('lang'), lang);
      assert.equal(await demo.locator('html').evaluate(() => self.origin), 'null');
      if (options === PHONE) {
        assert(await page.evaluate(() => document.querySelector('#demo iframe')!.getBoundingClientRect().top >=
          document.querySelector('#top')!.getBoundingClientRect().bottom), 'The header covers the demo label');
      }
      if (shots) await page.screenshot({ path: `${shots}/webkit-${lang}.png` });
      await context.close();
    }
    assert(!asked.some(({ path }) => asksTtc(path)));
  } finally {
    await engine.close();
    await stop();
  }
}

/** The phone and the page around it speak one language and wear one light. */
async function looks() {
  const { origin, stop } = serve();
  // Only for pictures: with the demo in the page's own process a phone's density can be pretended.
  const near = await chromium.launch({ channel: 'chrome', args: [...BLOCKED, '--disable-features=IsolateSandboxedIframes', '--disable-site-isolation-trials'] });
  const WORDS = { en: /Demo/, ka: /დემო/, ru: /Демо/ };
  await Promise.all((['en', 'ka', 'ru'] as const).map(async lang => {
    for (const colorScheme of ['light', 'dark'] as const) for (const [name, options] of shots ? [['desktop', { ...DESKTOP, deviceScaleFactor: 2 }], ['phone', { ...PHONE, deviceScaleFactor: 2 }]] as const : [['desktop', DESKTOP]] as const) {
      const context = await near.newContext({ ...options, colorScheme });
      const page = await context.newPage();
      await page.goto(origin + (lang === 'en' ? '/?stay' : `/${lang}/`));
      if (name === 'phone') await page.locator('#demo-start').tap();
      await running(page);
      const demo = page.frameLocator('#demo iframe');
      assert.match(await text(demo.getByTestId('demo-mark')), WORDS[lang]);
      assert.equal(await demo.locator('html').getAttribute('lang'), lang);
      const dark = await demo.locator('img[src*="evening"]').count() > 0;
      assert.equal(dark, colorScheme === 'dark');
      if (shots) {
        await page.locator('#demo').evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await Bun.sleep(2500);
        await page.screenshot({ path: `${shots}/${name}-${lang}-${colorScheme}.png` });
      }
      await context.close();
    }
  }));
  await near.close();
  await stop();
}

let failed = false;
const only = process.argv.slice(2);
try {
  const chosen = Object.entries({ apart, mouse, finger, late, without, looks, safari })
    .filter(([name]) => only.length ? only.includes(name) : name !== 'safari' || !!process.env.DEMO_WEBKIT);
  // Every one of them moves a map. The pictures come last, or they wait for the graphics card.
  for (const together of [chosen.filter(([, check]) => check !== looks), chosen.filter(([, check]) => check === looks)]) await Promise.all(together.map(async ([name, check]) => {
    const since = Date.now();
    try {
      await check();
      console.log(`${name} ✓ ${((Date.now() - since) / 1000).toFixed(1)} s`);
    } catch (error) {
      failed = true;
      if (shots) await Promise.all(browser.contexts().flatMap(context => context.pages()).map((page, nth) => page.screenshot({ path: `${shots}/failed-${name}-${nth}.png` }).catch(() => {})));
      console.error(`${name} ✗`, error);
    }
  }));
} finally {
  await browser.close();
  site.kill();
}
process.exit(failed ? 1 : 0);
