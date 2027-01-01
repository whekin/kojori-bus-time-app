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
import { exitsOf } from '../src/transit/trip-exit';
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
/** Where 324, 374 and 382 to Tbilisi call too; the stop across the road is 1:3084. */
const shindisi = network.stopById.get('1:3645')!;
const alsoThere = network.ways.filter(w => ['324', '374', '382'].includes(w.route.shortName) && w.stops.slice(0, -1).includes(shindisi));
const boardedShindisi = readyKojoriTrips('toTbilisi', shindisi.id).toTbilisi;
const boardedAcross = readyKojoriTrips('toKojori', '1:3084').toKojori;
/** From across the road 374 and 382 leave too, and turn round long before Kojori: the ready trip has nothing to do with them. */
const across = network.stopById.get('1:3084')!;
const leavesAcross = network.ways.filter(w => !['380', '316'].includes(w.route.shortName) && w.stops.slice(0, -1).includes(across));
const turning = leavesAcross.find(w => w.route.shortName === '374')!;
const ordinary: FavoritesState = { version: 2, favorites: [toKojori, toTbilisi], selectedId: toTbilisi.id };
const key = '@kojori_favorites_v1';

// The first bus is two minutes late. Only live data can give 11 min, only the timetable can give 14:05.
const arrivals = (road: boolean, line = way) => [{
  shortName: line.route.shortName, vehicleMode: line.route.mode, patternSuffix: line.patternSuffix,
  headsign: line.headsign.en, realtime: true, realtimeArrivalMinutes: road ? 7 : 11, scheduledArrivalMinutes: road ? 8 : 9,
}];
/** The whole line, as TTC gives it: five minutes to the second stop, or two from stop to stop. */
const clockAt = (start: string, minutes: number) => new Date(Date.parse(`${date}T${start}:00Z`) + minutes * 60_000).toISOString().slice(11, 16);
const schedule = (road: boolean, line = way) => [{
  fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: [date],
  stops: line.stops.map(({ id, name }, position) => ({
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
  if (name === `/v2/stops/${(road ? along : stop).id}/arrival-times` || name === `/v2/stops/${shindisi.id}/arrival-times`) return arrivals(road);
  if (name === `/v2/stops/${across.id}/arrival-times`) return arrivals(false, turning);
  if (name === `/v3/routes/${turning.route.id}/schedule` && path.searchParams.get('patternSuffix') === turning.patternSuffix) return schedule(false, turning);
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
 * `add`: one more trip is found on the map, also when the phone knows where the rider is.
 * `stop`: Buses opens with the trip's own buses, and all of the stop's stand behind one tap until the stop changes.
 * `stop-silent`: the same with TTC refusing: no time is made up.
 * `shared`: with no exit the ready trip has every line that goes as far as 380 and 316 go together, from the stop in hand;
 * nothing of it is saved, and an exit comes first. `shared-unread`: without the lines of the city it has its own two.
 * `exit`: the rider names the stop they get off at. Every line that goes there is told, here and at a stop looked at, and
 * nothing else; it outlives a restart and leaves the trip as it was once taken away. `exit-unread`: the lines of the city
 * do not come.
 * `exit-map`: the same stop is found on a map inside the picker. A tap only looks, one button takes; back leads to the list as it was.
 * `exit-map-back`: from across the street, where one line skips a stop and another does not go as far.
 * `brought`: a link with an exit to a trip that is there already takes over the exit and the stop, and one tap undoes it.
 */
type Mode = 'preview' | 'denied' | 'save' | 'no-timetable' | 'rough' | 'hung' | 'over' | 'kojori' | 'road' | 'lost' | 'scroll' | 'silent' | 'first' | 'add' | 'stop' | 'stop-silent' | 'shared' | 'shared-unread' | 'exit' | 'exit-unread' | 'exit-map' | 'exit-map-back' | 'brought';
type Look = { name: string; language: 'ru' | 'en' | 'ka'; width: number; height: number; scheme: 'light' | 'dark'; moves?: true };
const PHONE: Look = { name: '', language: 'ru', width: 390, height: 844, scheme: 'light' };

async function check(mode: Mode, look = PHONE) {
  const denied = mode === 'denied' || mode === 'stop-silent';
  const atStop = mode === 'stop' || mode === 'stop-silent';
  const onMap = mode === 'exit-map' || mode === 'exit-map-back';
  const remembers = atStop || mode === 'shared' || mode === 'shared-unread' || onMap || mode === 'exit' || mode === 'exit-unread' || mode === 'brought';
  let unread = mode === 'exit-unread' || mode === 'shared-unread';
  const initial: FavoritesState = atStop ? { ...ordinary, favorites: [boardedAcross, toTbilisi], selectedId: boardedAcross.id }
    : mode === 'shared-unread' ? { ...ordinary, favorites: [toKojori, boardedShindisi] }
    : onMap ? { ...ordinary, favorites: [boardedAcross, boardedShindisi], selectedId: mode === 'exit-map' ? boardedShindisi.id : boardedAcross.id }
    : mode === 'exit-unread' ? { ...ordinary, favorites: [toKojori, { ...toTbilisi, exit: { id: '1:3639', label: 'Freedom Square' } }] }
    : mode === 'brought' ? { ...ordinary, favorites: [toKojori, { ...toTbilisi, title: 'Work' }], selectedId: toKojori.id } : ordinary;
  const rider = mode === 'kojori' ? { latitude: 41.6615, longitude: 44.7008 }
    : (({ lat, lon }) => ({ latitude: lat, longitude: lon }))(mode === 'road' ? along : mode === 'scroll' || mode === 'silent' ? square : stop);
  const context = await browser.newContext({
    viewport: { width: look.width, height: look.height }, locale: look.language, timezoneId: 'Asia/Tbilisi', colorScheme: look.scheme,
    isMobile: true, hasTouch: true, reducedMotion: look.moves ? 'no-preference' : 'reduce', serviceWorkers: 'block',
    storageState: { cookies: [], origins: mode === 'first' ? [] : [{ origin, localStorage: [
      { name: key, value: JSON.stringify(initial) },
      { name: '@kojori_settings_v2', value: JSON.stringify({ language: look.language, launchBehavior: mode === 'over' || remembers ? 'remember' : 'ask', shareUsageCount: false }) },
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
    if (url.origin !== origin || (unread && url.pathname.includes('ttc-network'))) return route.abort();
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
      p.name === 'geolocation' ? Promise.resolve({ state: 'allowed' in window ? 'granted' : state }) : query(p) });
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
    // Boarded in Shindisi, the ready trip waits for these lines itself, and keeps their timetables as those of its own.
    const waitedFor = mode === 'exit-map' ? alsoThere.map(line => `"${line.key}"`) : [];
    const looked = kept.filter(name => (name.includes(way.route.id) || name.includes(turning.route.id)) && !waitedFor.some(line => name.includes(line)));
    assert.deepEqual(looked, [], 'A look must not keep the timetable');
  };
  const russian = look.language === 'ru';
  const nextStop = page.getByRole('button', { name: { ru: 'Следующая остановка', en: 'Next stop', ka: 'შემდეგი გაჩერება' }[look.language], exact: true });
  /** Along the way from Kojori Center with the arrow, as a finger does it. */
  const lookAtShindisi = async () => {
    const { stops } = network.ways.find(({ key: line }) => line === '1:R97505/1:01')!;
    const ids = stops.map(item => item.id);
    for (const stopId of ids.slice(ids.indexOf('1:3078') + 1, ids.indexOf(shindisi.id) + 1)) {
      await nextStop.click();
      await id(`looking-stop-${stopId}`).waitFor();
    }
  };
  /** The 324 of `arrivals`, among the buses to wait for: the next one has its route first, and the ones after it have it last. */
  const seen324 = page.locator('[aria-label*="324"]').filter({ hasText: /324[\s\S]*13:45|13:45[\s\S]*324/ }).first();

  await page.goto(origin + '/app/' + (mode === 'brought' ? '#trip=tbilisi.3639.to*851~kojori.3084' : ''));
  if (mode === 'brought') {
    await id('active-boarding-stop-1:3639').waitFor();
    await page.waitForFunction(k => (JSON.parse(localStorage.getItem(k)!) as FavoritesState).favorites[1]!.exit?.id === '1:851', key);
    const { selectedId, favorites: [home, work] } = await stored();
    assert.deepEqual([selectedId, work!.title, work!.stopId], [toTbilisi.id, 'Work', '1:3639']);
    assert.deepEqual(work!.boardings.slice(0, toTbilisi.boardings.length), toTbilisi.boardings);
    assert.deepEqual(home, toKojori, 'No exit was brought for the way back');
    await id('slot-saved').waitFor();
    await capture('brought');
    await id('slot-saved').getByRole('button').click();
    await page.waitForFunction(([k, trip]) => (JSON.parse(localStorage.getItem(k!)!) as FavoritesState).selectedId === trip, [key, toKojori.id]);
    assert.deepEqual(await stored(), initial);
    // Taken once, it is gone from the address.
    assert.equal(new URL(page.url()).hash, '');
    await page.reload();
    await id(`active-boarding-stop-${toKojori.stopId}`).waitFor();
    assert.deepEqual(await stored(), initial);
    assert.equal(reports, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Nearby brought passed');
    return;
  }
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
  if (mode === 'add') {
    // Allowed only now: a phone that knows the place at once would leave the start screen for the trip.
    await id('start-add-trip').waitFor();
    await page.evaluate(() => Object.assign(window, { allowed: true }));
    await id('start-add-trip').click();
    // The place is known: the lines around the rider are there, and the map beside them.
    await page.locator('[data-testid^="near-line-"]').first().waitFor();
    await capture('add');
    await id('find-on-map').click();
    await id('city-map').waitFor();
    await page.waitForTimeout(1_500);
    await capture('add-map');
    // The rider stands at the stop, and the map is centred on them.
    const map = (await id('city-map').boundingBox())!;
    const sheet = (await page.getByText('Покажем, что от неё идёт').boundingBox())!;
    const [top, bottom] = [60, sheet.y - 18];
    await page.touchscreen.tap(map.x + map.width / 2, top + (bottom - top) * 0.58);
    await press(row);
    await page.waitForFunction(k => (JSON.parse(localStorage.getItem(k)!) as FavoritesState).favorites.length === 3, key);
    assert((await stored()).favorites.some(({ stopId, boardings }) => stopId === stop.id && boardings.some(b => b.route.id === way.route.id)));
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Nearby add passed');
    return;
  }
  if (atStop) {
    const mine = id('stop-my-trip'), all = id('stop-all-buses'), list = id(`all-at-${across.id}`);
    const line = id(`leaves-${turning.key}`);
    const chosen = async (which: typeof mine) => assert.equal(await which.getAttribute('aria-checked'), 'true');
    const others = () => asked.filter(path => leavesAcross.some(({ route }) => path.includes(route.id)));
    /** The trip's own board, without anybody else's lines. */
    const ownBoard = async () => {
      await list.waitFor({ state: 'hidden' });
      assert.equal(await page.locator('[data-testid^="leaves-"]').count(), 0);
    };
    await id(`active-boarding-stop-${across.id}`).waitFor();
    await all.waitFor();
    await chosen(mine);
    await ownBoard();
    await page.waitForTimeout(1_000);
    assert.deepEqual(others(), [], 'Other lines are asked about only once they are asked for');
    await capture(`${mode}-mine`);

    await press(all);
    await list.waitFor();
    await chosen(all);
    const rows = page.locator('[data-testid^="leaves-"]');
    assert.deepEqual((await rows.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-testid')!))).sort(), ['leaves-toKojori', ...leavesAcross.map(w => `leaves-${w.key}`)].sort());
    const kojori = await id('leaves-toKojori').innerText();
    assert.match(kojori, /380[\s\S]*316/);
    if (russian) assert.match(await line.innerText(), /374[\s\S]*→\s*.*Табахмела/);
    if (denied) {
      await line.filter({ hasText: 'Время неизвестно' }).waitFor();
      await id('missing-silent').waitFor();
      assert.doesNotMatch(await list.innerText(), /TTC онлайн/);
    } else await line.filter({ hasText: russian ? /TTC онлайн[\s\S]*11\s*мин/ : /11/ }).waitFor();
    await page.waitForTimeout(500);
    const plans = others().filter(path => path.includes('/schedule'));
    if (!denied) assert.equal(plans.length, leavesAcross.length);
    assert.deepEqual(others(), plans, 'The list needs timetables only');
    await capture(`${mode}-all`);

    // A line is only looked at, and back leads to the same list.
    for (const leave of [() => back.click(), () => page.goBack()]) {
      await press(line);
      await ride.waitFor();
      await page.waitForTimeout(500);
      await leave();
      await ride.waitFor({ state: 'hidden' });
      await list.waitFor();
      await chosen(all);
    }
    await untouched();

    await press(mine);
    await ownBoard();

    // Another stop, this one again, and another tab begin with the trip.
    await press(all);
    await list.waitFor();
    await nextStop.click();
    await page.locator('[data-testid^="looking-stop-"]').waitFor();
    await ownBoard();
    if (russian) {
      await page.getByRole('button', { name: 'Вернуться к своей остановке' }).last().click();
      await id(`active-boarding-stop-${across.id}`).waitFor();
      await ownBoard();
      await press(all);
      await list.waitFor();
      await page.getByTestId('explore-map').getByRole('button', { name: /Шиндиси/ }).first().dispatchEvent('click');
      await ownBoard();
      await all.waitFor();
      await press(all);
      await list.waitFor();
      await page.getByRole('tab', { name: 'Настройки', exact: true }).click();
      await list.waitFor({ state: 'hidden' });
      await page.goBack();
      await all.waitFor();
      await ownBoard();
      await chosen(mine);
    }
    assert.equal(await located(), 0);
    assert.equal(reports, 0);
    assert.deepEqual(errors, []);
    await untouched();
    await context.close();
    console.log(`Nearby ${look.name}${mode} passed`);
    return;
  }
  if (mode === 'shared-unread') {
    // The trip never says that something is wrong: its own buses are all it promises.
    await id('next-bus').waitFor();
    await page.waitForTimeout(1_000);
    for (const line of ['380', '316']) assert.equal(await id(`route-tag-${line}`).count(), 1);
    for (const line of ['324', '374', '382']) assert.equal(await id(`route-tag-${line}`).count(), 0);
    assert.equal(await page.locator('[data-testid^="no-ride-"]').count(), 0);
    assert.deepEqual(await stored(), initial);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Nearby shared-unread passed');
    return;
  }
  if (mode === 'shared') {
    const clear = id('exit-clear'), five = ['380', '316', '324', '374', '382'], others = () => asked.filter(path => alsoThere.some(({ route }) => path.includes(route.id)));
    const tags = async (...lines: string[]) => {
      await page.waitForFunction(count => document.querySelectorAll('[data-testid^="route-tag-"]').length === count, lines.length);
      for (const line of lines) assert.equal(await id(`route-tag-${line}`).count(), 1, line);
    };
    const stopNow = (stopId: string) => page.waitForFunction(([k, one, wanted]) =>
      (JSON.parse(localStorage.getItem(k!)!) as FavoritesState).favorites.find(item => item.id === one)!.stopId === wanted, [key, toTbilisi.id, stopId]);
    const until = (exit: string | null) => page.waitForFunction(([k, one, wanted]) =>
      (JSON.parse(localStorage.getItem(k!)!) as FavoritesState).favorites.find(item => item.id === one)!.exit?.id === (wanted ?? undefined), [key, toTbilisi.id, exit]);
    // From Kojori only its own two go to the city, and nobody else is asked about.
    await id('active-boarding-stop-1:3078').waitFor();
    await id('next-bus').waitFor();
    await tags('380', '316');
    await page.waitForTimeout(700);
    assert.deepEqual(others(), []);

    // The stop looked at counts, though the trip is boarded in Kojori still.
    await lookAtShindisi();
    await seen324.waitFor();
    await tags(...five);
    assert.equal(await id('stop-all-buses').count(), 0, 'Everything is there already');
    assert.equal(await clear.count(), 0, 'No exit that nobody has chosen');
    assert.deepEqual(await stored(), initial);
    await capture('shared-look');

    // Boarded there, it is the same trip with its own two lines.
    await press(id('scene-board-here'));
    await stopNow(shindisi.id);
    await id(`active-boarding-stop-${shindisi.id}`).waitFor();
    await seen324.waitFor();
    const boarded = await stored(), mine = boarded.favorites.find(({ id: one }) => one === toTbilisi.id)!;
    assert.deepEqual([...new Set(mine.boardings.map(({ route }) => route.shortName))].sort(), ['316', '380']);
    assert.ok(!('exit' in mine || 'exitFrom' in mine || 'own' in mine));
    assert.deepEqual(boarded.favorites[0], toKojori);
    await capture('shared-board');

    await page.getByRole('tab').nth(1).click();
    for (const line of five) await id(`timetable-route-${line}`).waitFor();
    assert.equal(await id('timetable-exit').getByTestId('exit-clear').count(), 0);
    await capture('shared-timetable');
    await page.goto(origin + '/app/');
    await seen324.waitFor();
    if (russian) {
      await page.getByRole('button', { name: 'Тбилиси', exact: true }).first().click();
      const card = id(`start-${toTbilisi.id}`);
      if (!await card.count()) await id('card-direction-toggle').click();
      await card.waitFor();
      await page.waitForFunction(name => /324 \S*13:45/.test(document.querySelector(`[data-testid="${name}"]`)?.getAttribute('aria-label') ?? ''), `start-${toTbilisi.id}`);
      assert.doesNotMatch((await card.getAttribute('aria-label'))!, /Куда:/);
      await capture('shared-start');
      await page.goBack();
      await card.waitFor({ state: 'hidden' });
    }

    // An exit comes first: the 324 does not stop there. Without it everything is back.
    await press(id('exit-choose').first());
    await id('exit-search').fill('4636');
    await press(id('exit-1:4636'));
    await until('1:4636');
    await tags('380', '316', '374', '382');
    await seen324.waitFor({ state: 'hidden' });
    await clear.first().click();
    await until(null);
    await tags(...five);
    await seen324.waitFor();
    assert.deepEqual(await stored(), boarded);
    assert.equal(await located(), 0);
    assert.equal(reports, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Nearby ${look.name}shared passed`);
    return;
  }
  if (mode === 'exit-unread') {
    // The lines of the city did not come: nobody says which buses go there, and nobody guesses.
    await id('no-ride-failed').first().waitFor();
    assert.equal(await id('next-bus').count(), 0);
    await capture('exit-unread');
    unread = false;
    await id('no-ride-failed').first().getByTestId('retry').click();
    await id('next-bus').waitFor();
    assert.equal(await id('no-ride-failed').count(), 0, 'Known to one tab, known to all');
    assert.deepEqual(await stored(), initial);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Nearby exit-unread passed');
    return;
  }
  if (onMap) {
    const trip = mode === 'exit-map' ? boardedShindisi : boardedAcross;
    const allowed = new Set(exitsOf(network, trip).map(exit => exit.stop.id));
    const map = id('exit-map'), search = id('exit-search'), take = id('exit-take'), list = id('exit-on-map');
    const exitNow = async () => (await stored()).favorites.find(({ id: one }) => one === trip.id)!.exit?.id;
    const until = (exit: string | null) => page.waitForFunction(([k, one, wanted]) =>
      (JSON.parse(localStorage.getItem(k!)!) as FavoritesState).favorites.find(item => item.id === one)!.exit?.id === (wanted ?? undefined), [key, trip.id, exit]);
    const sign = (stopId: string) => map.getByRole('button', { name: new RegExp(`, #${stopId.slice(2)}$`) });
    /** The stops drawn where a finger can reach them: under the header, over the card, with nothing on top. */
    const drawn = () => map.getByRole('button', { name: /, #\d+$/ }).evaluateAll(nodes => nodes.flatMap(node => {
      const box = node.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height * 0.75;
      const over = document.elementFromPoint(x, y);
      return over?.closest('[data-testid="city-map"]') ? [{ id: `1:${/#(\d+)$/.exec(node.getAttribute('aria-label')!)![1]}`, x, y }] : [];
    }));
    /** A finger on the picture itself, at the foot of the sign. */
    const tap = async (stopId: string) => {
      await sign(stopId).waitFor({ state: 'attached' });
      await page.waitForTimeout(400);
      const at = (await drawn()).find(one => one.id === stopId);
      assert.ok(at, `${stopId} is not within reach`);
      await page.touchscreen.tap(at.x, at.y);
      await id(`exit-look-${stopId}`).waitFor();
    };
    const others = () => new Set(asked.filter(path => alsoThere.some(({ route }) => path.includes(route.id))));
    /** What the board under it asks about by itself. */
    let board = new Set<string>();
    const quiet = () => assert.deepEqual([...others()].filter(path => !board.has(path)), [], 'The map asks TTC nothing');
    const openMap = async () => {
      await press(list);
      await map.waitFor();
      await page.waitForTimeout(600);
    };
    const type = async (stopId: string) => {
      await search.fill(stopId.slice(2));
      await id(`exit-${stopId}`).waitFor();
    };
    await id(`active-boarding-stop-${trip.stopId}`).waitFor();
    if (mode === 'exit-map') await seen324.waitFor();
    await page.waitForTimeout(1_000);
    board = others();
    if (mode === 'exit-map-back') assert.equal(board.size, 0);
    await press(id('exit-choose').first());
    await id('exit-picker').waitFor();
    await id('exit-close').waitFor();
    await capture(`${mode}-list`);
    await openMap();
    await capture(`${mode}-start`);
    // No stop but those of the list, and the one across the street is none of them.
    const shown = (await drawn()).map(one => one.id);
    assert.ok(shown.includes(trip.stopId!) && shown.length > 3, `Only ${shown.length} stops at first`);
    assert.deepEqual(shown.filter(one => one !== trip.stopId && !allowed.has(one)), []);

    if (mode === 'exit-map-back') {
      // Left out at present: it says why, and there is nothing to press.
      const back3084 = async (stopId: string) => {
        await back.click();
        await type(stopId);
        await openMap();
        await tap(stopId);
      };
      await back3084('1:4580');
      assert.match(await id('exit-look-1:4580').innerText(), /380/);
      assert.equal(await take.count(), 0, 'A stop that is left out cannot be taken');
      await capture(`${mode}-left-out`);
      await back3084('1:4187');
      const only316 = await id('exit-look-1:4187').innerText();
      assert.match(only316, /#4187 · 316 ·/);
      await back3084('1:3436');
      assert.match(await id('exit-look-1:3436').innerText(), /#3436 · (380, 316|316, 380) ·/);
      await untouched();
      quiet();
      await capture(`${mode}-3436`);
      await take.click();
      await until('1:3436');
      await id('exit-picker').waitFor({ state: 'hidden' });
    } else {
      const [freedom, too] = ['1:3639', '1:3894'];
      // Looking around chooses nothing.
      const open = await map.getByTestId('city-map').boundingBox();
      const middle = { x: open!.x + open!.width / 2, y: open!.y + open!.height * 0.45 };
      const before = await sign(trip.stopId!).boundingBox();
      await page.mouse.move(middle.x, middle.y);
      await page.mouse.down();
      await page.mouse.move(middle.x - 60, middle.y + 40, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(300);
      const moved = await sign(trip.stopId!).boundingBox();
      assert.ok(Math.abs(moved!.x - before!.x + 60) < 12 && Math.abs(moved!.y - before!.y - 40) < 12, 'The map follows the finger');
      const wide = (await drawn()).length;
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(500);
      const far = await sign(trip.stopId!).boundingBox();
      assert.ok(far!.x !== moved!.x || (await drawn()).length !== wide, 'The wheel zooms');
      await page.mouse.wheel(0, -500);
      await page.waitForTimeout(500);
      // The first stop within reach, then away from it.
      const some = (await drawn()).find(one => one.id !== trip.stopId)!;
      await page.touchscreen.tap(some.x, some.y);
      await take.waitFor();
      await capture(`${mode}-look`);
      await id('exit-unlook').click();
      await take.waitFor({ state: 'hidden' });
      await untouched();

      // Where one boards one does not get off.
      await back.click();
      await map.waitFor({ state: 'hidden' });
      await openMap();
      await tap(trip.stopId!);
      assert.equal(await take.count(), 0);
      await back.click();

      // What was typed leads the map there, and is still there after it.
      const typed = { ru: 'свобод', en: 'freedom', ka: 'თავისუფლ' }[look.language];
      await search.fill(typed);
      await id(`exit-${too}`).waitFor();
      await openMap();
      await capture(`${mode}-typed`);
      await tap(freedom);
      for (const line of ['316', '324', '374', '380', '382']) assert.ok((await id(`exit-look-${freedom}`).innerText()).includes(line), `${line} goes to ${freedom}`);
      await capture(`${mode}-freedom`);
      await id(`exit-beside-${too}`).click();
      await id(`exit-look-${too}`).waitFor();
      await capture(`${mode}-beside`);
      for (const leave of [() => page.goBack(), () => page.keyboard.press('Escape')]) {
        await leave();
        await map.waitFor({ state: 'hidden' });
        assert.equal(await search.inputValue(), typed);
        assert.equal(await page.locator('[data-testid^="exit-1:"]').count(), 2);
        await untouched();
        await openMap();
      }
      await tap(freedom);
      quiet();
      await take.click();
      await id('exit-picker').waitFor({ state: 'hidden' });
      await until(freedom);
      const { exit: _, ...rest } = (await stored()).favorites.find(({ id: one }) => one === trip.id)!;
      assert.deepEqual(rest, trip, 'Only the exit is new');
      await id(`active-boarding-stop-${trip.stopId}`).waitFor();

      // Another one instead, from the flag to the platform beside it.
      await press(id('exit-choose').first());
      await openMap();
      await capture(`${mode}-chosen`);
      await tap(freedom);
      assert.equal(await take.count(), 0, 'It is chosen already');
      await id(`exit-beside-${too}`).click();
      assert.equal(await exitNow(), freedom);
      await capture(`${mode}-change`);
      await take.click();
      await until(too);
      await id('exit-picker').waitFor({ state: 'hidden' });
    }
    // Closing the map as a whole leaves nothing behind, and the stop can still be taken away in the list.
    const chosen = await exitNow();
    await press(id('exit-choose').first());
    await openMap();
    await id('stage-close').click();
    await id('exit-picker').waitFor({ state: 'hidden' });
    assert.equal(await exitNow(), chosen);
    await page.waitForFunction(() => !(window.history.state as { over?: number } | null)?.over);
    await press(id('exit-choose').first());
    await press(id('exit-remove'));
    await until(null);
    assert.deepEqual(await stored(), initial);
    if (russian && mode === 'exit-map') {
      // In the editor it is a draft: the browser's back leads from the map to the list, and only saving keeps the stop.
      await page.getByRole('tab', { name: 'Настройки', exact: true }).click();
      await id('settings-section-commute').click();
      for (const saves of [false, true]) {
        await id(`settings-trip-${trip.id}`).getByRole('button').first().click();
        const save = page.getByRole('button', { name: 'Сохранить поездку' });
        await save.waitFor();
        await id('exit-choose').last().click();
        await openMap();
        await page.goBack();
        await map.waitFor({ state: 'hidden' });
        await type('1:3639');
        await openMap();
        await tap('1:3639');
        await take.click();
        await id('exit-picker').waitFor({ state: 'hidden' });
        assert.match(await id('exit-choose').last().innerText(), /Свободы/);
        assert.deepEqual(await stored(), initial);
        if (saves) {
          await save.click();
          await until('1:3639');
        } else await page.goBack();
        await save.waitFor({ state: 'hidden' });
        if (!saves) assert.deepEqual(await stored(), initial);
      }
    }
    assert.equal(await located(), 0, 'Nobody asks where the rider is');
    assert.equal(reports, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Nearby ${look.name}${mode} passed`);
    return;
  }
  if (mode === 'exit') {
    const [boarding, freedom] = ['1:3078', '1:3639'];
    const mine = id('exit-row'), choose = mine.getByTestId('exit-choose'), clear = mine.getByTestId('exit-clear'), next = id('next-bus');
    const saved = async () => (await stored()).favorites.find(({ id: trip }) => trip === toTbilisi.id)!;
    /** Nothing but the exit has changed. */
    const kept = async (exit: string | undefined) => {
      const { exit: now, ...rest } = await saved();
      assert.equal(now?.id, exit);
      assert.deepEqual({ ...await stored(), favorites: (await stored()).favorites.map(trip => trip.id === toTbilisi.id ? rest : trip) }, initial);
    };
    const until = (exit: string | null) => page.waitForFunction(([k, trip, wanted]) =>
      (JSON.parse(localStorage.getItem(k!)!) as FavoritesState).favorites.find(item => item.id === trip)!.exit?.id === (wanted ?? undefined), [key, toTbilisi.id, exit]);
    await id(`active-boarding-stop-${boarding}`).waitFor();
    await choose.waitFor();
    await kept(undefined);
    await capture('exit-none');
    await press(choose);
    await id('exit-picker').waitFor();
    await id('exit-1:3782').waitFor();
    await capture('exit-picker');
    await id('exit-search').fill({ ru: 'свобод', en: 'freedom', ka: 'თავისუფლ' }[look.language]);
    await id('exit-1:3894').waitFor();
    assert.deepEqual(await page.locator('[data-testid^="exit-1:"]').evaluateAll(all => all.map(node => node.getAttribute('data-testid'))), [`exit-${freedom}`, 'exit-1:3894']);
    await capture('exit-search');
    await press(id(`exit-${freedom}`));
    await id('exit-picker').waitFor({ state: 'hidden' });
    await until(freedom);
    await kept(freedom);
    await id(`active-boarding-stop-${boarding}`).waitFor();
    if (russian) assert.match(await choose.innerText(), /Куда:.*Свободы/);
    await capture('exit-set');

    // Another line is asked about only where it goes to the exit. From Shindisi 324, 374 and 382 do, and TTC sees the 324.
    const others = () => asked.filter(path => alsoThere.some(({ route }) => path.includes(route.id)));
    assert.deepEqual(others(), []);
    await lookAtShindisi();
    await seen324.waitFor();
    for (const line of ['324', '374', '382', '380', '316']) await id(`route-tag-${line}`).waitFor();
    await kept(freedom);
    await capture('exit-shindisi');
    // Here everything goes there, and there is nothing to add.
    assert.equal(await id('stop-all-buses').count(), 0);

    // Another tab and a restart find it as it was.
    await page.getByRole('tab').nth(1).click();
    await id('timetable-exit').getByTestId('exit-clear').waitFor();
    await capture('exit-timetable');
    await page.goto(origin + '/app/');
    await clear.waitFor();
    await kept(freedom);

    if (russian) {
      await page.getByRole('button', { name: 'Тбилиси', exact: true }).first().click();
      const card = id(`start-${toTbilisi.id}`);
      // The way back is the first to be seen, and knows nothing of this exit.
      assert.doesNotMatch((await id(`start-${toKojori.id}`).getAttribute('aria-label'))!, /Куда:/);
      await id('card-direction-toggle').click();
      await card.waitFor();
      assert.match((await card.getAttribute('aria-label'))!, /Куда: Площадь Свободы/);
      await page.getByText(/Центр Коджори → Площадь Свободы/).first().waitFor();
      await capture('exit-start');
      await page.goBack();
      await card.waitFor({ state: 'hidden' });
    }

    // Right on the map: off at Shindisi. Past it nothing goes there, and all buses of that stop are still a tap away.
    await lookAtShindisi();
    await press(mine.getByTestId('exit-here'));
    await until(shindisi.id);
    await kept(shindisi.id);
    await id(`active-boarding-stop-${boarding}`).waitFor();
    await lookAtShindisi();
    await id('no-ride-here').waitFor();
    await nextStop.click();
    await id('no-ride-none').waitFor();
    assert.equal(await next.count(), 0, 'No bus that goes elsewhere');
    await capture('exit-nothing');
    await page.getByRole('button', { name: { ru: 'Предыдущая остановка', en: 'Previous stop', ka: 'წინა გაჩერება' }[look.language], exact: true }).click();
    await id('no-ride-here').waitFor();
    await press(id('stop-all-buses'));
    await id(`all-at-${shindisi.id}`).waitFor();
    assert.equal(await page.locator('[data-testid^="leaves-"]').count(), alsoThere.length + 1);
    await press(id('stop-my-trip'));
    await id('no-ride-here').waitFor();

    await clear.click();
    await until(null);
    // As it was before, down to the last byte of the trip.
    assert.deepEqual(await stored(), initial);
    await next.waitFor();
    assert.equal(await located(), 0);
    assert.equal(reports, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Nearby ${look.name}${mode} passed`);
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
    await id('ride-bus').first().filter({ hasText: /до вас[\s\S]*7\s*мин[\s\S]*13:43/ }).waitFor();
    await page.waitForTimeout(500);
    assert.match(await id('ride-bus').first().innerText(), /до вас[\s\S]*13:43/);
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
      await id('ride-bus').first().filter({ hasText: russian ? /(TTC онлайн|Следующая — ваша)[\s\S]*11\s*мин[\s\S]*13:45/ : /13:45/ }).waitFor();
      if (mode === 'no-timetable') await id('ride-trouble').filter({ hasText: 'Не удалось загрузить расписание' }).waitFor();
      else await id('ride-bus').nth(1).filter({ hasText: russian ? /31\s*мин[\s\S]*14:05/ : /14:05/ }).waitFor();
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
  ['scroll', { ...PHONE, name: 'wide-', width: 1_100, height: 800 }], ['first'], ['add'],
  ['stop'], ['stop-silent'], ['stop', { name: 'wide-', language: 'ru', width: 1_100, height: 800, scheme: 'light' }],
  ['stop', { name: 'ka-narrow-dark-', language: 'ka', width: 320, height: 640, scheme: 'dark' }], ['stop', { ...PHONE, name: 'en-', language: 'en' }],
  ['shared'], ['shared-unread'], ['shared', { name: 'ka-narrow-dark-', language: 'ka', width: 320, height: 640, scheme: 'dark' }], ['shared', { name: 'en-wide-', language: 'en', width: 1_100, height: 800, scheme: 'light' }],
  ['exit-unread'], ['brought'], ['exit'], ['exit', { name: 'ka-narrow-dark-', language: 'ka', width: 320, height: 640, scheme: 'dark' }], ['exit', { name: 'en-wide-', language: 'en', width: 1_100, height: 800, scheme: 'light' }],
  ['exit-map'], ['exit-map-back'], ['exit-map', { name: 'ka-narrow-dark-', language: 'ka', width: 320, height: 640, scheme: 'dark' }],
  ['exit-map', { name: 'en-wide-', language: 'en', width: 1_100, height: 800, scheme: 'light' }],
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
