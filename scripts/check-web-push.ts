/** Local smoke test of the exported app. See docs/pwa-deployment.md. Never contacts TTC or a push service. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createRequestHandler } from 'expo-server/adapter/bun';
import { BAKED_SCHEDULES } from '../assets/ttc-baked';
import { readyKojoriTrips } from '../src/transit/legacy';
import { chromium } from './miniature/node_modules/playwright-core';

const handler = createRequestHandler({ build: resolve('dist/server') });
const server = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/app') || url.pathname.startsWith('/app/ttc')) return new Response('', { status: 503 });
    url.pathname = url.pathname.slice(4) || '/';
    const file = Bun.file(resolve('dist/client') + decodeURIComponent(url.pathname));
    if (url.pathname !== '/' && await file.exists()) return new Response(file);
    if (!['/', '/timetable', '/settings', '/explore'].includes(url.pathname)) return new Response('', { status: 404 });
    return handler(new Request(url, request));
  },
});
const origin = server.url.origin;
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
  const { toTbilisi } = readyKojoriTrips();
  const date = BAKED_SCHEDULES['380_toTbilisi'][0].serviceDates[0];
  const now = Date.parse(`${date}T13:55:00+04:00`);
  let clock = now;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'ru-RU', timezoneId: 'Asia/Tbilisi', isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  });
  let enabled = false;
  let active: { id: string; expiresAt: number } | null = null;
  let follows = 0, checks = 0, usage = 0;
  let token: string | null = null;
  let rejectStop = false, offline = false, loseReceipt = false;
  const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type' };
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    if (url.pathname.includes('usage')) usage++;
    if (offline || !url.pathname.startsWith('/v1/web-push/')) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    assert.equal(url.search, '');
    if (url.pathname.endsWith('/config')) {
      const publicKey = Buffer.from([4, ...Array(64).fill(0)]).toString('base64url');
      return route.fulfill({ json: enabled ? { enabled, publicKey } : { enabled }, headers });
    }
    const body = req.postDataJSON();
    token ??= body.token;
    assert(typeof token === 'string' && token.length === 43 && token === body.token);
    if (url.pathname.endsWith('/status')) {
      checks++;
      return route.fulfill({ json: { active }, headers });
    }
    if (url.pathname.endsWith('/stop')) {
      if (rejectStop) return route.abort();
      if (body.id === active?.id) active = null;
      return route.fulfill({ status: 204, headers });
    }
    assert.equal(url.pathname, '/v1/web-push/follow');
    assert.equal(body.version, 1);
    assert.equal(body.plan.lang, 'ru');
    assert.deepEqual(Object.keys(body.plan).sort(),
      ['routeId', 'route', 'pattern', 'stopId', 'scheduledAt', 'from', 'to', 'basis', 'lang', 'liveAt', 'slots', 'skips'].sort());
    assert(body.plan.slots.some((s: { at: number }) => s.at === body.plan.scheduledAt));
    assert.deepEqual(Object.keys(body.subscription).sort(), ['endpoint', 'keys']);
    active = { id: `test-${++follows}`, expiresAt: clock + 45 * 60_000 };
    if (loseReceipt) return route.abort();
    return route.fulfill({ json: active, headers });
  });
  await context.addInitScript(trip => {
    localStorage.setItem('@kojori_settings_v2', JSON.stringify({ language: 'ru', shareUsageCount: false }));
    localStorage.setItem('@kojori_favorites_v1', JSON.stringify({ version: 2, favorites: [trip], selectedId: trip.id }));
    localStorage.setItem('@gzaap_hints_v1', JSON.stringify({ told: ['back', 'stop', 'usual', 'widget', 'follow', 'news', 'install'], days: [] }));
    Object.defineProperty(navigator, 'standalone', { value: sessionStorage.installed === 'yes' });
    Object.defineProperty(Notification, 'permission', { get: () => sessionStorage.allowed ?? 'default' });
    Object.defineProperty(Notification, 'requestPermission', { value: async () => {
      if (!navigator.userActivation.isActive) throw new Error('Missing user gesture');
      sessionStorage.asked = 'yes';
      return sessionStorage.allowed = sessionStorage.refuse ? 'denied' : 'granted';
    } });
    Object.defineProperty(PushManager.prototype, 'subscribe', { value: async (options: PushSubscriptionOptionsInit) => {
      if (!options.userVisibleOnly || !options.applicationServerKey) throw new Error('Missing push options');
      return { endpoint: 'https://web.push.apple.com/fake', toJSON: () => ({ keys: { p256dh: 'fake', auth: 'fake' } }) };
    } });
  }, toTbilisi);
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.clock.setFixedTime(now);
  const id = (name: string) => page.getByTestId(name);
  const bell = id('next-bus').getByTestId('follow-bus');
  await page.goto(origin + '/app/');
  await id('next-bus').waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller != null);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  assert.equal(scope, origin + '/app/');
  assert.equal(await id('follow-bus').count(), 0);
  enabled = true;
  await page.reload();
  await bell.click();
  await id('install-steps').waitFor();
  assert(await page.evaluate(() => !sessionStorage.asked));
  await page.evaluate(() => { sessionStorage.installed = 'yes'; sessionStorage.refuse = 'yes'; });
  await page.goto(origin + '/app/');
  await page.reload();
  await bell.click();
  assert(await page.evaluate(() => !sessionStorage.asked));
  await id('confirm-reminder').click();
  await page.getByRole('alert').waitFor();
  assert.equal(follows, 0);
  await id('close-reminder').click();
  await page.evaluate(() => { delete sessionStorage.refuse; delete sessionStorage.allowed; });
  await bell.click();
  await id('confirm-reminder').dblclick();
  await id('stop-following').first().waitFor();
  assert.equal(follows, 1);
  const checked = page.waitForResponse(r => r.url().endsWith('/status'));
  await page.reload();
  await id('stop-following').first().waitFor();
  await checked;
  await id('later-bus').first().click();
  await id('follow-bus').last().click();
  assert((await id('reminder-dialog').innerText()).includes('заменит'));
  await id('confirm-reminder').click();
  await id('reminder-dialog').waitFor({ state: 'hidden' });
  assert.equal(follows, 2);
  await page.getByRole('tab').nth(1).click();
  await id('timetable-minutes').nth(3).click();
  await id('timetable-bus').getByTestId('follow-bus').click();
  await id('confirm-reminder').click();
  await id('reminder-dialog').waitFor({ state: 'hidden' });
  assert.equal(follows, 3);
  const [worker] = context.serviceWorkers();
  await worker.evaluate(async () => {
    const sw = self as unknown as ServiceWorkerGlobalScope;
    // A synthetic notification click has no OS focus grant. Keep the actual WindowClient.postMessage.
    const matchAll = sw.clients.matchAll.bind(sw.clients);
    // Navigation during the test replaces WindowClient instances.
    sw.clients.matchAll = async () => (await matchAll({ type: 'window' })).map(client => ({
      url: client.url, focus: async () => client, postMessage: message => client.postMessage(message),
    }));
    sw.registration.showNotification = async (title, options) => {
      if (title !== '380 · ≈ 5 мин' || !options?.body?.includes('Расписание')) throw new Error('Wrong notification');
      const click = Object.assign(new Event('notificationclick'), {
        notification: { data: options.data, close() {} }, waitUntil: (promise: Promise<void>) => promise,
      });
      sw.dispatchEvent(click);
    };
    sw.dispatchEvent(Object.assign(new Event('push'), {
      data: { json: () => ({ version: 1, id: 'test-3', route: '380', minutes: 5, stage: 5, arrivalAt: Date.now(), lang: 'ru', basis: 'timetable' }) },
      waitUntil: (promise: Promise<void>) => promise,
    }));
  });
  await page.waitForURL(url => /^\/app\/?$/.test(url.pathname));
  rejectStop = true;
  await id('stop-following').first().click();
  await page.getByRole('alert').waitFor();
  await id('close-reminder').click();
  rejectStop = false;
  await id('stop-following').first().click();
  await id('stop-following').first().waitFor({ state: 'hidden' });
  assert.equal(active, null);
  // The server accepted the follow but its response never reached the browser.
  const before = checks;
  loseReceipt = true;
  await bell.click();
  await id('confirm-reminder').click();
  await id('stop-following').first().waitFor();
  assert.equal(follows, 4);
  assert(checks > before);
  assert.equal(await id('reminder-dialog').count(), 0);
  enabled = false;
  await page.reload();
  await id('next-bus').waitFor();
  assert.equal(await id('stop-following').count() + await id('follow-bus').count(), 0);
  enabled = true;
  // At 14:41 the next bus may already be here by its usual time. At 14:55
  // the 15:06 still has time for an alert, and the previous subscription expired.
  clock = now + 60 * 60_000;
  await page.clock.setFixedTime(clock);
  await page.reload();
  await bell.waitFor();
  assert.equal(await id('stop-following').count(), 0);
  assert(await page.evaluate(() => !localStorage.getItem('@gzaap_push_v1')));
  loseReceipt = false;
  await bell.click();
  await id('confirm-reminder').click();
  await id('stop-following').first().waitFor();
  assert.equal(follows, 5);
  await worker.evaluate(async () => {
    const sw = self as unknown as ServiceWorkerGlobalScope;
    sw.registration.showNotification = async () => {};
    for (const id of ['test-4', 'test-5']) {
      await new Promise<void>((resolve, reject) => sw.dispatchEvent(Object.assign(new Event('push'), {
        data: { json: () => ({ version: 1, id, route: '380', minutes: 2, stage: 2, arrivalAt: Date.now(), lang: 'ru', basis: 'typical' }) },
        waitUntil: (promise: Promise<void>) => promise.then(resolve, reject),
      })));
    }
  });
  await id('stop-following').first().waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('@gzaap_push_v1')!).last.id), 'test-5');
  assert.equal(usage, 0);
  offline = true;
  await context.setOffline(true);
  await page.reload();
  await id('next-bus').waitFor();
  assert.equal(await id('follow-bus').count(), 0);
  console.log('Web Push smoke passed, including offline reload');
} finally {
  await browser.close();
  server.stop(true);
}
