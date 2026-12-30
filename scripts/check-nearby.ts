/** After web:build, run NODE_ENV=production NEARBY_SHOTS=/tmp/nearby bun scripts/check-nearby.ts. Names of modes after it run only those. */
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { createRequestHandler } from 'expo-server/adapter/bun';
import { BAKED_SCHEDULES } from '../assets/ttc-baked';
import data from '../assets/ttc-network.json';
import catalog from '../assets/ttc-routes.json';
import { readyKojoriTrips } from '../src/transit/legacy';
import type { FavoritesState } from '../src/transit/model';
import { readNetwork, type NetworkFile } from '../src/transit/network';
import { chromium } from './miniature/node_modules/playwright-core';

const network = readNetwork(data as unknown as NetworkFile, catalog.routes);
const stop = network.stopById.get('1:4564')!;
const way = network.ways.find(w => w.route.shortName === '324' && w.stops.includes(stop) && w.headsign.en.includes('Baratashvili'))!;
const date = BAKED_SCHEDULES['380_toTbilisi'][0].serviceDates[0];
const now = Date.parse(`${date}T13:34:00+04:00`);
/** `road`: one bus has left at 13:30 and is on its way here, the next one stands where the line starts. */
const along = way.stops[7]!;
const roadNow = now + 2 * 60_000;
/** Many lines leave around here, more than a sheet shows at once. */
const square = network.stopById.get('1:815')!;
const { toKojori, toTbilisi } = readyKojoriTrips();
const initial: FavoritesState = { version: 2, favorites: [toKojori, toTbilisi], selectedId: toTbilisi.id };
const key = '@kojori_favorites_v1';

// The first bus is two minutes late. Only live data can give 11 min, only the timetable can give 14:05.
const arrivals = (road: boolean) => [{
  shortName: way.route.shortName, vehicleMode: way.route.mode, patternSuffix: way.patternSuffix,
  headsign: way.headsign.en, realtime: true, realtimeArrivalMinutes: road ? 7 : 11, scheduledArrivalMinutes: road ? 8 : 9,
}];
/** The whole line, as TTC gives it: five minutes to the second stop, or two from stop to stop. */
const clockAt = (start: string, minutes: number) => new Date(Date.parse(`${date}T${start}:00Z`) + minutes * 60_000).toISOString().slice(11, 16);
const schedule = (road: boolean) => [{
  fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: [date],
  stops: way.stops.map(({ id, name }, position) => ({
    id, name: name.en, position,
    arrivalTimes: road ? ['13:30', '14:00'].map(start => clockAt(start, position * 2)).join() : ['13:38', '14:00'].map(start => clockAt(start, position && 3 + position * 2)).join(),
  })),
}];
// Already past the village's first stop, so that the map has a bus to show.
const passed = way.stops[Math.max(way.stops.indexOf(stop) - 3, 0)]!;
const bus = { vehicleId: '1:1', lat: passed.lat, lon: passed.lon, heading: 90, nextStopId: way.stops[way.stops.indexOf(passed) + 1]!.id };
const roadBuses = [
  { vehicleId: '1:1', lat: way.stops[3]!.lat, lon: way.stops[3]!.lon, heading: 90, nextStopId: way.stops[4]!.id },
  { vehicleId: '1:2', lat: way.stops[0]!.lat, lon: way.stops[0]!.lon, heading: 90, nextStopId: '' },
];
function ttcPath(url: URL) {
  return new URL(url.searchParams.get('path') ?? '/', url.origin);
}
function mockTtc(path: URL, road: boolean) {
  const name = decodeURIComponent(path.pathname);
  if (name === `/v2/stops/${(road ? along : stop).id}/arrival-times`) return arrivals(road);
  if (name === `/v3/routes/${way.route.id}/schedule` && path.searchParams.get('patternSuffix') === way.patternSuffix) return schedule(road);
  if (name === `/v3/routes/${way.route.id}/stops-of-patterns`) return way.stops.map(s => ({ stop: { ...s, name: s.name.en } }));
  if (name === `/v3/routes/${way.route.id}/positions`) return { [way.patternSuffix]: road ? roadBuses : [bus] };
  return name.endsWith('/positions') || name.endsWith('/polylines') ? {} : [];
}

// Only the root document reaches Expo. Its real TTC proxy is never dispatched.
const handler = createRequestHandler({ build: resolve('dist/server') });
const client = resolve('dist/client');
const server = Bun.serve({
  hostname: '127.0.0.1', port: 0,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/app/') {
      url.pathname = '/';
      return handler(new Request(url, request));
    }
    const file = resolve(client, '.' + decodeURIComponent(url.pathname.slice(4)));
    if (url.pathname.startsWith('/app/') && file.startsWith(client + sep) && await Bun.file(file).exists()) return new Response(Bun.file(file));
    return new Response(null, { status: 404 });
  },
});
const origin = server.url.origin;
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });

/**
 * `preview`: list, line, back, nothing saved. `denied`: no location and TTC answers 403. `save`: only the button saves.
 * `no-timetable`: TTC sees the bus, its timetable does not come. `rough`: only an area is known. `hung`: the browser
 * never answers. `over`: opened from the trip's name on the map. `kojori`: 380 and 316 are one row and one look.
 * `road`: a bus on its way is live also while the next one stands at the start. `lost`: the phone, asked again, does not
 * find the rider. `scroll`: a long list is where it was left, and out of reach meanwhile. `silent`: the end of a long list
 * stays in place while TTC, which has refused, is asked again.
 * `first`: on the first launch a row is still a trip at once.
 */
type Mode = 'preview' | 'denied' | 'save' | 'no-timetable' | 'rough' | 'hung' | 'over' | 'kojori' | 'road' | 'lost' | 'scroll' | 'silent' | 'first';
type Look = { name: string; language: 'ru' | 'en' | 'ka'; width: number; height: number; scheme: 'light' | 'dark'; moves?: true };
const PHONE: Look = { name: '', language: 'ru', width: 390, height: 844, scheme: 'light' };

async function check(mode: Mode, look = PHONE) {
  const denied = mode === 'denied';
  const rider = mode === 'kojori' ? { latitude: 41.6615, longitude: 44.7008 }
    : (({ lat, lon }) => ({ latitude: lat, longitude: lon }))(mode === 'road' ? along : mode === 'scroll' || mode === 'silent' ? square : stop);
  const context = await browser.newContext({
    viewport: { width: look.width, height: look.height }, locale: look.language, timezoneId: 'Asia/Tbilisi', colorScheme: look.scheme,
    isMobile: true, hasTouch: true, reducedMotion: look.moves ? 'no-preference' : 'reduce', serviceWorkers: 'block',
    storageState: { cookies: [], origins: mode === 'first' ? [] : [{ origin, localStorage: [
      { name: key, value: JSON.stringify(initial) },
      { name: '@kojori_settings_v2', value: JSON.stringify({ language: look.language, launchBehavior: mode === 'over' ? 'remember' : 'ask', shareUsageCount: false }) },
      { name: '@gzaap_hints_v1', value: JSON.stringify({ told: ['back', 'stop', 'usual', 'widget', 'follow', 'news', 'install'], days: [] }) },
    ] }] },
  });
  let reports = 0;
  const asked: string[] = [];
  /** `silent`: questions about stops hang while `hangs`, until they are refused all together. */
  let hangs = true;
  const hanging: (() => Promise<void>)[] = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (/\/v1\/(usage|ttc-counts|observations|web-push\/(?!config))/.test(url.pathname)) reports++;
    const tile = /^\/map\/([a-z0-9-]+\/(?:art|front)\/\d+_\d+_\d+\.avif)$/.exec(url.pathname);
    if (tile) {
      const path = resolve(process.env.MAP_DIR ?? 'scripts/miniature/out/map', tile[1]!);
      if (await Bun.file(path).exists()) return route.fulfill({ path });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/app/ttc') {
      const path = ttcPath(url);
      asked.push([decodeURIComponent(path.pathname), path.searchParams.get('patternSuffix')].filter(Boolean).join(' '));
      if (mode === 'silent' && path.pathname.endsWith('/arrival-times')) {
        // One that the page has given up meanwhile cannot be answered.
        const refuse = () => route.fulfill({ status: 403 }).catch(() => {});
        if (hangs) hanging.push(refuse);
        else await refuse();
        return;
      }
      if (denied || (mode === 'no-timetable' && path.pathname.endsWith('/schedule'))) return route.fulfill({ status: 403 });
      return route.fulfill({ json: mockTtc(path, mode === 'road') });
    }
    return route.continue();
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.addInitScript(({ mode, latitude, longitude }) => {
    // Expo checks permissions for passive hints. Each position request is counted, and the first should follow a tap.
    let state = 'prompt';
    const query = navigator.permissions.query.bind(navigator.permissions);
    Object.defineProperty(navigator.permissions, 'query', { value: (p: PermissionDescriptor) =>
      p.name === 'geolocation' ? Promise.resolve({ state }) : query(p) });
    const locate = (ok: PositionCallback, fail: PositionErrorCallback) => {
      sessionStorage.located = Number(sessionStorage.located ?? 0) + 1;
      if (mode === 'hung') {
        // Answers only when the test says so, long after the rider has turned to something else.
        Object.assign(window, { answerLate: () => ok({ coords: { latitude, longitude, accuracy: 5 }, timestamp: Date.now() } as GeolocationPosition) });
        return;
      }
      // What the phone says when it is asked again, see `lost`.
      const { again } = window as unknown as { again?: 'timeout' | 'rough' | 'late' };
      if (again === 'timeout') return fail({ code: 3, TIMEOUT: 3 } as GeolocationPositionError);
      if (again === 'late') {
        Object.assign(window, { answerLate: () => ok({ coords: { latitude: 41.7225, longitude: 44.7515, accuracy: 5 }, timestamp: Date.now() } as GeolocationPosition) });
        return;
      }
      if (again === 'rough') return ok({ coords: { latitude: 41.7225, longitude: 44.7515, accuracy: 1_800 }, timestamp: Date.now() } as GeolocationPosition);
      state = mode === 'denied' ? 'denied' : 'granted';
      if (mode === 'denied') fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
      else ok({ coords: { latitude, longitude, accuracy: mode === 'rough' ? 1_800 : 5 }, timestamp: Date.now() } as GeolocationPosition);
    };
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: locate, watchPosition: locate, clearWatch() {} } });
  }, { mode, ...rider });

  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(mode === 'road' ? roadNow : now);
  const id = (name: string) => page.getByTestId(name);
  const start = id('start-nearby'), row = id(`leaves-${way.key}`), ride = id('nearby-ride'), back = id('finder-back');
  // A sheet comes up from below the screen. Clicked before it is there, the browser would scroll the screen itself to it.
  const press = async (what: typeof row, options?: { trial: boolean }) => {
    await what.waitFor();
    for (let tries = 0, last = -1; tries < 60; tries++) {
      const box = await what.boundingBox();
      if (box && box.y === last && box.y + box.height <= look.height) break;
      last = box?.y ?? -1;
      await page.waitForTimeout(50);
    }
    await what.click(options);
  };
  const stored = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)!) as FavoritesState, key);
  const located = () => page.evaluate(() => Number(sessionStorage.located ?? 0));
  const capture = async (name: string) => {
    if (!process.env.NEARBY_SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    await page.screenshot({ path: resolve(process.env.NEARBY_SHOTS, look.name + name + '.png'), animations: 'disabled' });
  };
  const untouched = async () => {
    assert.deepEqual(await stored(), initial);
    const kept = await page.evaluate(() => Object.keys(localStorage).filter(name => name.includes('"schedule"')));
    assert.deepEqual(kept.filter(name => name.includes(way.route.id)), [], 'A look must not keep the timetable');
  };
  const russian = look.language === 'ru';

  await page.goto(origin + '/app/');
  if (mode === 'first') {
    await page.getByText('Показать автобусы рядом', { exact: true }).click();
    await press(row);
    await page.waitForFunction(k => JSON.parse(localStorage.getItem(k) ?? '{}').favorites?.length === 1, key);
    assert.equal((await stored()).favorites[0]!.stopId, stop.id);
    assert.equal(await ride.count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Nearby first passed');
    return;
  }
  if (mode === 'over') await page.getByRole('button', { name: 'Тбилиси', exact: true }).first().click();
  await start.click({ trial: true });
  assert.equal(await located(), 0, 'Nobody is asked before a tap');
  await untouched();
  if (mode === 'preview') await capture('start');

  if (mode === 'kojori') {
    await start.click();
    await press(id('leaves-toTbilisi'));
    await id('ride-bus').first().waitFor();
    assert.match(await ride.innerText(), /380[\s\S]*316[\s\S]*Тбилиси/);
    await capture('kojori-ride');
    await untouched();
  } else if (mode === 'road') {
    await start.click();
    await row.filter({ hasText: /TTC онлайн[\s\S]*7\s*мин/ }).waitFor();
    await capture('road-list');
    // The map has asked for the stops of the line by now: with them the app can tell a bus that has not left.
    await page.waitForFunction(k => Object.keys(localStorage).some(name => name.includes('"stops"') && name.includes(k)), way.route.id);
    await press(row);
    await id('ride-bus').first().filter({ hasText: /13:43[\s\S]*TTC онлайн[\s\S]*7\s*мин/ }).waitFor();
    await page.waitForTimeout(500);
    assert.match(await id('ride-bus').first().innerText(), /13:43[\s\S]*TTC онлайн/);
    assert.doesNotMatch(await ride.innerText(), /не выехал/i, 'The bus on its way is not the one that stands at the start');
    await capture('road-ride');
    assert.equal(asked.filter(path => path === `/v3/routes/${way.route.id}/schedule ${way.patternSuffix}`).length, 1);
    await untouched();
  } else if (mode === 'lost') {
    const again = (what: string) => page.evaluate(answer => { Object.assign(window, { again: answer }); }, what);
    const locate = id('finder-locate');
    await start.click();
    await row.filter({ hasText: /TTC онлайн[\s\S]*11\s*мин/ }).waitFor();
    const walk = await row.innerText();
    // Nothing better than what is known: the list stays.
    for (const [index, what] of ['timeout', 'rough'].entries()) {
      await again(what);
      await locate.click();
      await page.waitForFunction(count => Number(sessionStorage.located) === count, index + 2);
      await page.waitForTimeout(200);
      assert.equal(await row.innerText(), walk);
    }
    // From a stop picked on the map: no place, the search, and back twice to the list.
    await again('timeout');
    await page.getByTestId('city-map').getByRole('button', { name: /Цавкиси/ }).first().dispatchEvent('click');
    await page.getByText('Рядом с вами', { exact: true }).waitFor({ state: 'hidden' });
    await locate.click();
    await id('find-input').waitFor();
    await page.getByText('Не видим геолокацию', { exact: false }).waitFor();
    await capture('lost-search');
    await page.goBack();
    await row.waitFor();
    await page.goBack();
    await row.filter({ hasText: /TTC онлайн[\s\S]*11\s*мин/ }).waitFor();
    assert.equal(await id('type-instead').count(), 0, 'Back must not lead to an endless search for the place');
    assert.equal(await row.innerText(), walk);
    await capture('lost-back');
    // An answer that comes when the rider looks at something else changes nothing.
    await again('late');
    await locate.click();
    await id('finder-search').click();
    await id('find-input').waitFor();
    await page.evaluate(() => (window as unknown as { answerLate: () => void }).answerLate());
    await page.waitForTimeout(300);
    await page.goBack();
    await row.waitFor();
    assert.equal(await row.innerText(), walk);
    await untouched();
  } else if (mode === 'scroll') {
    await start.click();
    const rows = page.locator('[data-testid^="leaves-"]');
    await rows.first().waitFor();
    await page.waitForTimeout(700);
    assert(await rows.count() > 15, 'Expected a long list');
    const scrolled = () => rows.first().evaluate(node => {
      for (let at = node.parentElement; at; at = at.parentElement) if (at.scrollHeight > at.clientHeight + 50 && getComputedStyle(at).overflowY !== 'visible' && getComputedStyle(at).overflowY !== 'hidden') return at.scrollTop;
      return -1;
    });
    if (look.width < 1_000) {
      await page.getByRole('button', { name: 'Показать все автобусы' }).last().click();
      await page.getByRole('button', { name: 'Показать больше карты' }).waitFor();
    }
    // As a hand does it: `scrollIntoView` would move what is around the list as well.
    const wheel = async (by: number) => {
      await page.mouse.move(look.width < 1_000 ? 200 : 100, look.height - 150);
      await page.mouse.wheel(0, by);
      await page.waitForTimeout(500);
    };
    await wheel(800);
    const before = await scrolled();
    assert(before > 200, `Expected to have scrolled, got ${before}`);
    const boxes = await rows.evaluateAll(all => all.map(node => node.getBoundingClientRect().y));
    const seenRow = rows.nth(boxes.findIndex(y => y > look.height / 2));
    const stood = await seenRow.boundingBox();
    const order = () => rows.evaluateAll(all => all.map(node => node.getAttribute('data-testid')));
    const listed = await order();
    /** How many buttons and fields there are and can be used: in the list under the ride, or in the open one. */
    const controls = (under: boolean) => page.evaluate(([row, hidden]) => {
      let list: Element | null = document.querySelector(`[data-testid="${row}"]`);
      while (list && !list.querySelector('input')) list = list.parentElement;
      if (hidden) list = list!.closest('[inert]');
      const all = [...list!.querySelectorAll<HTMLElement>('button, [role="button"], input')];
      return { usable: all.filter(node => node.getAttribute('aria-disabled') !== 'true' && !(node as HTMLInputElement).readOnly).length, all: all.length };
    }, [listed[0]!, under] as const);
    for (const leave of [() => back.click(), () => page.goBack()]) {
      const asks = asked.length;
      await seenRow.click();
      await ride.waitFor();
      await id('nearby-save').waitFor();
      await page.waitForTimeout(700);
      // Under the ride the list is neither seen nor reached, by a finger, a wheel, the Tab key or a screen reader, and asks nothing.
      assert.equal(await seenRow.isVisible(), false);
      assert.equal(await seenRow.evaluate(node => node.closest('[inert]') != null), true);
      const rests = await controls(true);
      assert(rests.all > 15 && rests.usable === 0, 'Android knows no `inert`: what its keyboard can reach has to be disabled');
      assert.equal(await page.evaluate(() => {
        for (let x = 5; x < innerWidth; x += 40) for (let y = 5; y < innerHeight; y += 40) if (document.elementFromPoint(x, y)?.closest('[inert]')) return `${x},${y}`;
        return null;
      }), null);
      assert(asked.slice(asks).every(path => !path.includes('/arrival-times')), 'The list under the ride must not ask');
      await wheel(300);
      assert.equal(await scrolled(), before);
      // From the first frame it is seen in: it neither starts from the top nor jumps.
      const frames = page.evaluate(([list, first]) => new Promise<number[]>(done => {
        const seen: number[] = [], until = performance.now() + 1_500;
        const look = () => {
          const row = document.querySelector(`[data-testid="${first}"]`);
          if (row && !document.querySelector(`[data-testid="${list}"]`)) {
            for (let at = row.parentElement; at; at = at.parentElement) if (at.scrollHeight > at.clientHeight + 50 && ['auto', 'scroll'].includes(getComputedStyle(at).overflowY)) { seen.push(at.scrollTop); break; }
          }
          if (performance.now() < until) requestAnimationFrame(look);
          else done(seen);
        };
        look();
      }), ['nearby-ride', listed[0]!] as const);
      await leave();
      const seen = await frames;
      assert(seen.length > 5 && seen.every(y => Math.abs(y - before) < 1), `Left at ${before}, seen at ${[...new Set(seen)].join()}`);
      assert.deepEqual(await order(), listed);
      const open = await controls(false);
      assert(open.all > 15 && open.usable === open.all, 'The list can be used again');
      assert.deepEqual(await seenRow.boundingBox(), stood);
    }
    await capture('scroll-back');
    // The list still scrolls by hand, and what is typed in it is there after a look too.
    await wheel(-300);
    assert(await scrolled() < before);
    await wheel(-2_000);
    await id('near-filter').fill('3');
    const some = await rows.count();
    assert(some > 1 && some < listed.length);
    await press(rows.nth(1));
    await ride.waitFor();
    // Neither the field nor the row keeps the keyboard. The browser takes it from what has become inert a moment later.
    await page.waitForFunction(() => document.activeElement === document.body);
    await back.click();
    await ride.waitFor({ state: 'hidden' });
    assert.equal(await id('near-filter').inputValue(), '3');
    assert.equal(await rows.count(), some);
    // Another visit is a new list.
    await back.click();
    await start.click();
    await rows.first().waitFor();
    await page.waitForTimeout(700);
    assert.equal(await rows.count(), listed.length);
    assert.equal(await scrolled(), 0);
    if (look.width > 1_000) {
      // A window made narrow under a ride: one ride, and the list behind it.
      await press(rows.nth(1));
      await ride.waitFor();
      await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
      await page.waitForTimeout(500);
      assert.equal(await id('nearby-save').count(), 1);
      await back.click();
      await rows.first().waitFor();
      assert.equal(await rows.count(), listed.length);
    }
    await untouched();
  } else if (mode === 'silent') {
    const rows = page.locator('[data-testid^="leaves-"]'), note = id('missing-silent'), unknown = page.getByText('Время неизвестно', { exact: false });
    const refuse = async () => {
      hangs = false;
      await Promise.all(hanging.splice(0).map(end => end()));
    };
    const visit = async () => {
      // Not with the mouse: before its click the browser would scroll the row into view and move the list by itself.
      await rows.last().evaluate(node => (node as HTMLElement).click());
      await ride.waitFor();
      await page.waitForTimeout(300);
      await back.click();
      await ride.waitFor({ state: 'hidden' });
    };
    await start.click();
    await rows.first().waitFor();
    // TTC has not said a word: the note comes after a while and stays after a look, but no row says that its time is unknown.
    await note.waitFor();
    assert.equal(await unknown.count(), 0, 'Nothing is unknown before the first answer');
    await visit();
    assert.equal(await note.isVisible(), true, 'The note must not go away and move the list');
    assert.equal(await unknown.count(), 0);
    await refuse();
    await unknown.first().waitFor();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Показать все автобусы' }).last().click();
    await page.getByRole('button', { name: 'Показать больше карты' }).waitFor();
    await page.mouse.move(200, look.height - 150);
    await page.mouse.wheel(0, 20_000);
    await page.waitForTimeout(500);
    const seen = async () => ({
      labels: await unknown.count(), note: await note.boundingBox(), end: await id('search-all').boundingBox(),
      rows: await rows.evaluateAll(all => all.map(node => [node.getAttribute('data-testid'), node.getBoundingClientRect().y, node.getBoundingClientRect().height])),
    });
    const before = await seen();
    assert(before.labels > 10 && before.end!.y < look.height, 'Expected the end of a long list without times');
    await capture('silent-end');
    // A minute later TTC is asked again, and does not answer for a while.
    hangs = true;
    await page.clock.setFixedTime(now + 61_000);
    await visit();
    while (!hanging.length) await page.waitForTimeout(50);
    await page.waitForTimeout(500);
    assert.deepEqual(await seen(), before, 'Asking again must not move the list');
    await capture('silent-again');
    await refuse();
    await page.waitForTimeout(500);
    assert.deepEqual(await seen(), before, 'Nor another refusal');
    await untouched();
  } else if (mode === 'hung') {
    await start.click();
    await id('type-instead').waitFor();
    await capture('finding');
    await id('type-instead').click();
    await id('find-input').fill('Цавкиси');
    await page.evaluate(() => (window as unknown as { answerLate: () => void }).answerLate());
    await page.waitForTimeout(300);
    assert.equal(await id('find-input').inputValue(), 'Цавкиси', 'A late answer must not take the search away');
    await id(`stop-${stop.id}`).click();
    await row.waitFor();
    await back.click();
    await back.click();
    await start.click({ trial: true });
    assert.equal(await located(), 1);
    await untouched();
  } else if (mode === 'rough') {
    await start.click();
    await page.getByText('Телефон знает только район', { exact: false }).waitFor();
    await capture('rough');
    await id('finder-search').click();
    await id('find-on-map').waitFor();
    await id('find-input').fill('324');
    await id('line-324').click();
    await id(`way-${way.key}`).click();
    await press(id(`board-${stop.id}`).first());
    await ride.waitFor();
    await untouched();
  } else {
    // Two quick taps are one question.
    if (denied) {
      await start.click();
      await page.getByText('Не видим геолокацию', { exact: false }).waitFor();
      await capture('denied');
      await id('find-on-map').waitFor();
      await id('find-input').fill('Тсавкиси');
      await id('line-324').waitFor();
      await capture('denied-search');
      await id(`stop-${stop.id}`).click();
    } else await start.evaluate(node => { (node as HTMLElement).click(); (node as HTMLElement).click(); });
    await press(row, { trial: true });
    assert.equal(await located(), 1);
    if (russian) assert.match(await row.innerText(), /324[\s\S]*→\s*.*Бараташвили/);
    const noTime = /\d+\s*мин(?!\s*пешком)|TTC онлайн|сейчас|\d\d:\d\d/i;
    if (denied) {
      await id('missing-silent').waitFor();
      await row.filter({ hasText: 'Время неизвестно' }).waitFor();
      assert.doesNotMatch(await row.innerText(), noTime);
    } else await row.filter({ hasText: russian ? /TTC онлайн[\s\S]*11\s*мин/ : /11/ }).waitFor();
    await capture(denied ? 'denied-list' : mode === 'preview' ? 'list' : `${mode}-list`);
    const before = asked.length;
    await press(row);
    await ride.waitFor();
    await id('nearby-save').waitFor();
    if (denied) {
      await id('ride-trouble').filter({ hasText: 'Это не значит, что автобусов нет' }).waitFor();
      assert.doesNotMatch(await ride.innerText(), noTime);
    } else {
      await id('ride-bus').first().filter({ hasText: russian ? /13:45[\s\S]*TTC онлайн[\s\S]*11\s*мин/ : /13:45/ }).waitFor();
      if (mode === 'no-timetable') await id('ride-trouble').filter({ hasText: 'Не удалось загрузить расписание' }).waitFor();
      else await id('ride-bus').nth(1).filter({ hasText: russian ? /14:05[\s\S]*Расписание TTC/ : /14:05/ }).waitFor();
    }
    if (russian) assert.match(await ride.innerText(), denied ? /324[\s\S]*Бараташвили/ : /324[\s\S]*Бараташвили[\s\S]*1 мин пешком/);
    await capture(denied ? 'denied-ride' : mode === 'preview' ? 'ride' : `${mode}-ride`);
    // The timetable and the live list were there already.
    if (!denied && mode !== 'no-timetable') assert.deepEqual(asked.slice(before).filter(path => /schedule|arrival-times/.test(path)), []);
    await untouched();

    if (mode === 'save') {
      await press(id('nearby-save'));
      await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)!).favorites.length === 3, key);
      const { favorites, selectedId } = await stored();
      const added = favorites.find(f => f.id !== toKojori.id && f.id !== toTbilisi.id);
      assert(added, 'Expected a new trip');
      assert.equal(selectedId, added.id);
      assert.deepEqual(favorites.filter(f => f !== added), initial.favorites);
      assert.equal(added.stopId, stop.id);
      assert(added.boardings.some(b => b.route.id === way.route.id && b.pattern.patternSuffix === way.patternSuffix && b.stop.id === stop.id));
      await capture('saved');
    } else {
      await back.click();
      await ride.waitFor({ state: 'hidden' });
      await row.waitFor();
      await press(row);
      await ride.waitFor();
      // The browser's own back goes the same way.
      await page.goBack();
      await ride.waitFor({ state: 'hidden' });
      await press(row, { trial: true });
      if (denied || mode === 'no-timetable') {
        // TTC has refused: going in and out does not ask it again, and a minute later it does.
        const refused = () => asked.filter(path => denied || path.includes('/schedule'));
        await page.waitForTimeout(300);
        const before = refused();
        assert(before.length);
        for (let i = 0; i < 3; i++) {
          await press(row);
          await ride.waitFor();
          await page.waitForTimeout(150);
          await back.click();
          await ride.waitFor({ state: 'hidden' });
          await page.waitForTimeout(150);
        }
        assert.deepEqual(refused().slice(before.length), [], 'Coming back must not repeat what TTC has just refused');
        await page.clock.setFixedTime(now + 61_000);
        await press(row);
        await ride.waitFor();
        await page.waitForTimeout(300);
        assert(refused().length > before.length, 'A minute later TTC is asked again');
        await back.click();
        await ride.waitFor({ state: 'hidden' });
        await press(row, { trial: true });
      }
      if (denied) {
        await page.goBack();
        await id('find-input').waitFor();
        assert.equal(await id('find-input').inputValue(), 'Тсавкиси');
      }
      await page.goBack();
      await back.waitFor({ state: 'hidden' });
      await start.click({ trial: true });
      await page.waitForTimeout(300);
      assert.equal(await located(), 1, 'Coming back is no reason to ask again');
      if (mode === 'over') {
        await page.goBack();
        await start.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Тбилиси', exact: true }).first().click({ trial: true });
      }
      await untouched();
    }
  }
  assert.equal(reports, 0);
  assert.deepEqual(errors, []);
  await context.close();
  console.log(`Nearby ${look.name}${mode} passed`);
}

const only = process.argv.slice(2);
const all = ([
  ['preview'], ['denied'], ['save'], ['no-timetable'], ['rough'], ['hung'], ['over'], ['kojori'], ['road'], ['lost'], ['silent'], ['scroll'], ['scroll', { ...PHONE, name: 'moves-', moves: true }],
  ['scroll', { ...PHONE, name: 'wide-', width: 1_100, height: 800 }], ['first'],
  ['preview', { name: 'ka-narrow-dark-', language: 'ka', width: 320, height: 640, scheme: 'dark' }],
  ['preview', { name: 'en-wide-', language: 'en', width: 1_100, height: 800, scheme: 'light' }],
] as [Mode, Look?][]).filter(([mode]) => !only.length || only.includes(mode));
try {
  // Three at a time: more would only slow the maps down.
  await Promise.all([0, 1, 2].map(async () => {
    for (let next = all.shift(); next; next = all.shift()) await check(...next);
  }));
} finally {
  await browser.close();
  server.stop(true);
}
