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
  const now = Date.parse(`${date}T13:34:00+04:00`);
  let clock = now;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'ru-RU', timezoneId: 'Asia/Tbilisi', isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  });
  let enabled = false;
  let active: { id: string; expiresAt: number } | null = null;
  let follows = 0, checks = 0, usage = 0;
  const leads: number[] = [];
  let token: string | null = null;
  let rejectFollow = false, rejectStop = false, offline = false, loseReceipt = false;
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
      ['routeId', 'route', 'pattern', 'stopId', 'scheduledAt', 'from', 'to', 'basis', 'lang', 'leadMinutes', 'liveAt', 'slots', 'skips'].sort());
    assert(body.plan.slots.some((s: { at: number }) => s.at === body.plan.scheduledAt));
    assert.deepEqual(Object.keys(body.subscription).sort(), ['endpoint', 'keys']);
    const { leadMinutes, from, liveAt } = body.plan;
    assert([5, 10, 15, 20, 30, 45, 60].includes(leadMinutes));
    assert(Math.min(from, liveAt ?? Infinity) >= clock + leadMinutes * 60_000);
    if (rejectFollow) return route.fulfill({ status: 400, headers });
    leads.push(leadMinutes);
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
      sessionStorage.asked = String(Number(sessionStorage.asked || 0) + 1);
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
  const capture = async (name: string) => {
    if (!process.env.PUSH_SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(process.env.PUSH_SHOTS, name + '.png'), animations: 'disabled' });
  };
  const dialog = id('reminder-dialog');
  const settings = id('reminder-settings');
  const tab = (index: number) => page.getByRole('tab').nth(index).click();
  const stop = id('stop-following').first();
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
  await dialog.getByText('Напомнить за 10 минут?').waitFor();
  await capture('first');
  await id('reminder-data').click();
  await dialog.getByText(/временно хранит/).waitFor();
  await dialog.getByTestId('lead-5').click();
  await dialog.getByText('Напомнить за 5 минут?').waitFor();
  await id('close-reminder').click();
  await bell.click();
  await dialog.getByText('Напомнить за 10 минут?').waitFor();
  await id('confirm-reminder').click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(follows, 0);
  await id('close-reminder').click();
  await page.evaluate(() => { delete sessionStorage.refuse; delete sessionStorage.allowed; });
  // Permission alone is insufficient. A failed first registration must still ask next time.
  rejectFollow = true;
  await bell.click();
  await id('confirm-reminder').click();
  await dialog.getByRole('alert').waitFor();
  await id('close-reminder').click();
  rejectFollow = false;
  const before = checks;
  loseReceipt = true;
  await bell.click();
  await dialog.getByTestId('lead-5').click();
  await id('confirm-reminder').dblclick();
  await stop.waitFor();
  assert(checks > before);
  assert.deepEqual(leads, [5]);
  loseReceipt = false;
  await tab(2);
  await settings.getByText('Напомнить за 5 минут').waitFor();
  await settings.getByTestId('lead-15').click();
  await settings.getByText(/только новых напоминаний/).waitFor();
  await capture('settings');
  assert.equal(follows, 1);
  await tab(0);
  await page.waitForURL(url => /^\/app\/?$/.test(url.pathname));
  const checked = page.waitForResponse(r => r.url().endsWith('/status'));
  await page.reload();
  await checked;
  await stop.waitFor();
  rejectStop = true;
  await stop.click();
  await dialog.getByRole('alert').waitFor();
  await id('close-reminder').click();
  rejectStop = false;
  await stop.click();
  await stop.waitFor({ state: 'hidden' });
  assert.equal(active, null);
  // One tap, even after a lost first receipt and a reload. The new preference persisted.
  await bell.click();
  await stop.waitFor();
  assert.deepEqual(leads, [5, 15]);
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.evaluate(() => sessionStorage.asked), '2');
  await id('later-bus').first().click();
  const later = id('follow-bus').last();
  await later.click();
  await dialog.getByText('Заменить напоминание?').waitFor();
  await capture('replace');
  await id('close-reminder').click();
  assert.equal(follows, 2);
  await later.click();
  await id('confirm-reminder').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(follows, 3);
  await tab(1);
  await id('timetable-minutes').nth(3).click();
  await id('timetable-bus').getByTestId('follow-bus').click();
  await id('confirm-reminder').click();
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(leads, [5, 15, 15, 15]);
  const [worker] = context.serviceWorkers();
  // A late message for the replaced ID must leave this bell alone.
  await worker.evaluate(async () => {
    const sw = self as unknown as ServiceWorkerGlobalScope;
    sw.registration.showNotification = async () => {};
    await new Promise<void>((resolve, reject) => sw.dispatchEvent(Object.assign(new Event('push'), {
      data: { json: () => ({ version: 1, id: 'test-3', route: '380', minutes: 14, stage: 15, arrivalAt: Date.now(), lang: 'ru', basis: 'typical' }) },
      waitUntil: (promise: Promise<void>) => promise.then(resolve, reject),
    })));
  });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('@gzaap_push_v1')!).active.id), 'test-4');
  active = null;
  await worker.evaluate(async () => {
    const sw = self as unknown as ServiceWorkerGlobalScope;
    // A synthetic click has no OS focus grant. Keep the actual WindowClient.postMessage.
    const matchAll = sw.clients.matchAll.bind(sw.clients);
    sw.clients.matchAll = async () => (await matchAll({ type: 'window' })).map(client => ({
      url: client.url, focus: async () => client, postMessage: message => client.postMessage(message),
    }));
    let shown = 0;
    let data;
    sw.registration.showNotification = async (title, options) => {
      shown++;
      if (title !== '380 · ≈ 13 мин' || !options?.body?.includes('Расписание')) throw new Error('Wrong notification');
      data = options.data;
    };
    await new Promise<void>((resolve, reject) => sw.dispatchEvent(Object.assign(new Event('push'), {
      data: { json: () => ({ version: 1, id: 'test-4', route: '380', minutes: 13, stage: 15, arrivalAt: Date.now(), lang: 'ru', basis: 'timetable' }) },
      waitUntil: (promise: Promise<void>) => promise.then(resolve, reject),
    })));
    if (shown !== 1) throw new Error('Expected one notification');
    sw.dispatchEvent(Object.assign(new Event('notificationclick'), {
      notification: { data, close() {} }, waitUntil: (promise: Promise<void>) => promise,
    }));
  });
  await page.waitForURL(url => /^\/app\/?$/.test(url.pathname));
  await stop.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('@gzaap_push_v1')!).last.id), 'test-4');
  // A long preference never silently registers an already missed reminder.
  await tab(2);
  await settings.getByTestId('lead-60').click();
  await tab(0);
  await bell.click();
  await dialog.getByText(/только для текущего рейса/).waitFor();
  assert.equal(await dialog.getByTestId('lead-60').count(), 0);
  assert.equal(follows, 4);
  // The decision is rechecked at confirmation even if the question has been open for too long.
  clock = now + 24 * 60_000;
  await page.clock.setFixedTime(clock);
  await id('confirm-reminder').click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(follows, 4);
  await id('close-reminder').click();
  clock = now;
  await page.clock.setFixedTime(clock);
  await page.reload();
  await bell.click();
  await dialog.getByTestId('lead-5').click();
  await id('confirm-reminder').click();
  await stop.waitFor();
  assert.equal(leads.at(-1), 5);
  await tab(2);
  await settings.getByText('Напомнить за 60 минут').waitFor();
  await settings.getByTestId('lead-10').click();
  await tab(0);
  await stop.click();
  await stop.waitFor({ state: 'hidden' });
  await page.evaluate(() => { delete sessionStorage.allowed; });
  await bell.click();
  await dialog.getByText('Напомнить за 10 минут?').waitFor();
  await id('confirm-reminder').click();
  await stop.waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.asked), '3');
  assert.deepEqual(leads, [5, 15, 15, 15, 5, 10]);
  offline = true;
  await context.setOffline(true);
  await page.reload();
  await stop.click();
  await dialog.getByRole('alert').waitFor();
  await id('close-reminder').click();
  await stop.waitFor();
  assert.equal(await id('follow-bus').count(), 0);
  offline = false;
  const reconnect = page.waitForResponse(r => r.url().endsWith('/status'));
  await context.setOffline(false);
  await reconnect;
  enabled = false;
  await page.reload();
  await id('next-bus').waitFor();
  assert.equal(await id('stop-following').count() + await id('follow-bus').count(), 0);
  enabled = true;
  clock = now + 60 * 60_000;
  await page.clock.setFixedTime(clock);
  await page.reload();
  await id('next-bus').waitFor();
  await page.waitForFunction(() => !localStorage.getItem('@gzaap_push_v1'));
  assert.equal(await id('stop-following').count(), 0);
  offline = true;
  await context.setOffline(true);
  await page.reload();
  await id('next-bus').waitFor();
  assert.equal(await id('follow-bus').count(), 0);
  assert.equal(usage, 0);
  console.log('Web Push smoke passed, including offline reload');
} finally {
  await browser.close();
  server.stop(true);
}
