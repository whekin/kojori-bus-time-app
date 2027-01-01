/**
 * Takes the website's pictures of the app, in every language, from a real web build:
 *
 *   NODE_ENV=production bunx expo export -p web --output-dir /tmp/gzaap-web
 *   bun scripts/site-pictures.ts /tmp/gzaap-web
 *   bun scripts/site-pictures.ts /tmp/gzaap-web exit   # only the picture at the top of the page
 *
 * - site/img/screens/<lang>/exit-<light|dark>.webp: the phone at the top of the page, choosing where to get off;
 * - site/img/screens/<lang>/<buses|timetable|trips>-<light|dark>.webp: a phone;
 * - site/img/screens/<lang>/looks.webp: one wide screen in all six themes;
 * - site/img/hills-<light|dark>.svg and stars.svg: the hills, the fortress and the night sky of the
 *   start screen.
 *
 * The clock and TTC are staged: a 380 three minutes from Kojori Center, on time, by the real
 * timetable. The other trips stand at real stops; their times are made up. Needs Google Chrome and
 * the bake's playwright-core and sharp (`bun install` in scripts/miniature once).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequestHandler } from 'expo-server/adapter/bun';

import { BAKED_POLYLINES, BAKED_SCHEDULES, BAKED_STOPS } from '../assets/ttc-baked';
import { THEME_IDS, THEMES } from '../src/constants/palettes';
import { HILLS_HEIGHT, landscapeColors, SKY_HEIGHT, startLandscape, startStars } from '../src/constants/start-landscape';
import { decodeGooglePolyline } from '../src/services/ttc';
import { readyKojoriTrips } from '../src/transit/legacy';
import { chromium, type Page } from './miniature/node_modules/playwright-core';
import sharp from './miniature/node_modules/sharp';

const root = resolve(import.meta.dir, '..');
const build = resolve(process.argv[2] ?? 'dist');
const onlyExit = process.argv[3] === 'exit';
const pictures = resolve(root, 'site/img');

const LANGUAGES = { en: 'en-GB', ka: 'ka-GE', ru: 'ru-RU' } as const;
type Language = keyof typeof LANGUAGES;
/** A quiet moment with a 380 coming to Kojori Center, by day and in the evening. */
const MOMENTS = { light: '13:06', dark: '18:14' } as const;
type Mode = keyof typeof MOMENTS;
const KOJORI_CENTER = '1:3078';
const COMES_IN_MIN = 3.8;

/** A weekday that the baked timetable covers. */
const date = BAKED_SCHEDULES['380_toTbilisi'][0]!.serviceDates.find(day => ![0, 6].includes(new Date(day).getUTCDay()))!;

/* ---------- Trips for the list ---------- */
const WORDS = {
  en: { work: 'Work', home: 'Home', narikala: 'Narikala', airport: 'Airport', varketili: 'Varketili', akhmeteli: 'Akhmeteli Theatre', rustaveli: 'Rustaveli', isani: 'Isani', rike: 'Rike', station: 'Station Square' },
  ka: { work: 'სამსახური', home: 'სახლი', narikala: 'ნარიყალა', airport: 'აეროპორტი', varketili: 'ვარკეთილი', akhmeteli: 'ახმეტელის თეატრი', rustaveli: 'რუსთაველი', isani: 'ისანი', rike: 'რიყე', station: 'სადგურის მოედანი' },
  ru: { work: 'Работа', home: 'Дом', narikala: 'Нарикала', airport: 'Аэропорт', varketili: 'Варкетили', akhmeteli: 'Театр Ахметели', rustaveli: 'Руставели', isani: 'Исани', rike: 'Рике', station: 'Вокзальная площадь' },
} satisfies Record<Language, Record<string, string>>;
type Word = keyof (typeof WORDS)['en'];
type Place = { name: Word; lat: number; lon: number };

const METRO = { id: '1:Metro_Metro_1', shortName: '1', longName: 'M/S Akhmeteli - M/S Varketili', mode: 'SUBWAY' };
const CABLE_CAR = { id: '1:Gondola_Gondola_1', shortName: '1', longName: 'Rike - Narikala', mode: 'GONDOLA' };
const AIRPORT_BUS = { id: '1:R97706', shortName: '337', longName: 'Station Square - Airport', mode: 'BUS' };
const RUSTAVELI: Place = { name: 'rustaveli', lat: 41.703497, lon: 44.7896467 };
const ISANI: Place = { name: 'isani', lat: 41.6866252, lon: 44.8399633 };
const RIKE: Place = { name: 'rike', lat: 41.6919936, lon: 44.8107788 };
const STATION: Place = { name: 'station', lat: 41.7225435, lon: 44.7977688 };
const VARKETILI: Place = { name: 'varketili', lat: 41.6918966, lon: 44.8708845 };
const AKHMETELI: Place = { name: 'akhmeteli', lat: 41.7913808, lon: 44.8146252 };
const NARIKALA: Place = { name: 'narikala', lat: 41.6880438, lon: 44.8072107 };
const AIRPORT: Place = { name: 'airport', lat: 41.6737, lon: 44.9548 };
/** `every` and `offset`: minutes between departures, and past midnight of the first. */
const EXTRA_TRIPS: { id: string; title: Word; route: typeof METRO; suffix: string; at: Place; to: Place; every: number; offset: number }[] = [
  { id: 'site-work', title: 'work', route: METRO, suffix: '0:01', at: RUSTAVELI, to: VARKETILI, every: 5, offset: 3 },
  { id: 'site-home', title: 'home', route: METRO, suffix: '1:01', at: ISANI, to: AKHMETELI, every: 5, offset: 4 },
  { id: 'site-narikala', title: 'narikala', route: CABLE_CAR, suffix: '0:01', at: RIKE, to: NARIKALA, every: 7, offset: 6 },
  { id: 'site-airport', title: 'airport', route: AIRPORT_BUS, suffix: '0:01', at: STATION, to: AIRPORT, every: 44, offset: 17 },
];

function storedTrips(lang: Language) {
  const words = WORDS[lang];
  const updatedAt = Date.parse(date) - 3_600_000;
  const trips = EXTRA_TRIPS.map(({ id, title, route, suffix, at, to }) => {
    const stop = { id: `1:${id}`, label: words[at.name], lat: at.lat, lon: at.lon };
    return { id, title: words[title], boardings: [{ route, pattern: { patternSuffix: suffix, headsign: words[to.name] }, stop, savedStopIds: [stop.id] }], stopId: stop.id };
  });
  const cached = (queryKey: string[], data: unknown) => [`@ttc_transit_v1:${JSON.stringify(queryKey)}`, JSON.stringify({ queryKey, data, updatedAt })] as const;
  const cache = Object.fromEntries(EXTRA_TRIPS.flatMap(({ id, route, suffix, at, to, every, offset }) => {
    const arrivalTimes = Array.from({ length: Math.floor((1440 - offset) / every) }, (_, i) => offset + i * every)
      .map(minute => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`).join(',');
    const line = `${route.id}/${suffix}`;
    // The picture of a trip is of the place it goes to, the last of these.
    const stops = [at, to].map((place, i) => ({ id: `1:${id}${i ? '-end' : ''}`, label: words[place.name], lat: place.lat, lon: place.lon }));
    return [
      cached(['transit', 'schedule', line], [{ fromDay: 'MONDAY', toDay: 'SUNDAY', serviceDates: [date], stops: [{ id: `1:${id}`, name: words[at.name], position: 1, arrivalTimes }] }]),
      ...['en', 'ka'].map(locale => cached(['transit', 'stops', line, locale], stops)),
    ];
  }));
  return { trips, cache };
}

/* ---------- A staged TTC ---------- */
type Point = { latitude: number; longitude: number };
const metres = (a: Point, b: Point) => Math.hypot((b.latitude - a.latitude) * 111_130, (b.longitude - a.longitude) * 83_140);

/** A bus so far before a stop along its line, heading there. */
function busBefore(line: Point[], stop: { lat: number; lon: number }, distance: number) {
  const at = { latitude: stop.lat, longitude: stop.lon };
  let nearest = line.reduce((best, point, i) => (metres(point, at) < metres(line[best]!, at) ? i : best), 0);
  for (let left = distance; nearest > 0; nearest -= 1) {
    const [a, b] = [line[nearest - 1]!, line[nearest]!];
    const step = metres(a, b);
    if (step >= left) {
      const t = left / step;
      const heading = (Math.atan2((b.longitude - a.longitude) * 83_140, (b.latitude - a.latitude) * 111_130) * 180 / Math.PI + 360) % 360;
      return { lat: b.latitude + (a.latitude - b.latitude) * t, lon: b.longitude + (a.longitude - b.longitude) * t, heading };
    }
    left -= step;
  }
  throw new Error('The line is too short');
}
const down = decodeGooglePolyline(BAKED_POLYLINES['380_toTbilisi']!);
const downStops = (BAKED_STOPS['380_toTbilisi'] as unknown as { stop: { id: string; lat: number; lon: number } }[]).map(({ stop }) => stop);
const before = downStops[downStops.findIndex(stop => stop.id === KOJORI_CENTER) - 1]!;
/** On its way up already, so nobody waits for it at the start. */
function goneUp(number: '380' | '316', vehicleId: string) {
  const { stop } = (BAKED_STOPS[`${number}_toKojori`] as unknown as { stop: { id: string; lat: number; lon: number } }[])[9]!;
  return { vehicleId, nextStopId: stop.id, ...busBefore(decodeGooglePolyline(BAKED_POLYLINES[`${number}_toKojori`]!), stop, 150) };
}
/** By route and direction. 380 goes up to Kojori as 0:01, 316 as 1:01. */
const BUSES: Record<string, object> = {
  '1:R97505/1:01': { vehicleId: '1:3553', nextStopId: before.id, ...busBefore(down, before, 170) },
  '1:R97505/0:01': goneUp('380', '1:3554'),
  '1:R98445/1:01': goneUp('316', '1:3555'),
};

/* ---------- The browser ---------- */
const handler = createRequestHandler({ build: `${build}/server` });
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const file = Bun.file(`${build}/client${decodeURIComponent(pathname)}`);
    return pathname !== '/' && await file.exists() ? new Response(file) : handler(request);
  },
});
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--host-resolver-rules=MAP gzaap-api.whekin.dev ~NOTFOUND'],
});

async function run(page: Page, ms: number) {
  for (let done = 0; done < ms; done += 250) {
    await page.clock.runFor(250);
    await page.waitForTimeout(60);
  }
}

async function openApp({ lang, theme, mode, width, height, scale }: {
  lang: Language; theme: string; mode: Mode; width: number; height: number; scale: number;
}) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, locale: LANGUAGES[lang], timezoneId: 'Asia/Tbilisi', colorScheme: mode,
    isMobile: width < 600, hasTouch: true,
  });
  // Without snow: the pictures stay for the whole year. A rider with the Kojori trips who has been told everything.
  const { toKojori, toTbilisi } = readyKojoriTrips();
  await context.addInitScript(stored => {
    for (const [key, value] of Object.entries(stored)) if (localStorage.getItem(key) == null) localStorage.setItem(key, JSON.stringify(value));
  }, {
    '@kojori_settings_v2': { colorSource: theme, themeMode: mode, winterMap: 'off' },
    '@kojori_favorites_v1': { version: 2, favorites: [toKojori, toTbilisi], selectedId: toKojori.id },
    '@gzaap_hints_v1': { told: ['back', 'stop', 'usual', 'widget', 'follow', 'news', 'install'], days: [] },
  });
  const page = await context.newPage();
  page.on('pageerror', error => console.warn(`${lang} ${theme}: ${error.message}`));
  const start = Date.parse(`${date}T${MOMENTS[mode]}:20+04:00`);
  await page.clock.install({ time: start });
  const due = start + COMES_IN_MIN * 60_000;
  await page.route('**/ttc?*', async route => {
    const path = decodeURIComponent(new URL(route.request().url()).searchParams.get('path') ?? '');
    if (path.includes('/arrival-times')) {
      const minutes = (due - await page.evaluate(() => Date.now())) / 60_000;
      return route.fulfill({ json: [{ shortName: '380', color: '00B38B', headsign: 'Tbilisi', patternSuffix: '1:01', vehicleMode: 'BUS', realtime: true, realtimeArrivalMinutes: minutes, scheduledArrivalMinutes: minutes }] });
    }
    if (path.includes('/positions')) {
      const suffix = path.includes('0:01') ? '0:01' : '1:01';
      const bus = BUSES[`${path.match(/routes\/([^/?]+)/)?.[1]}/${suffix}`];
      return route.fulfill({ json: { [suffix]: bus ? [bus] : [] } });
    }
    return route.fulfill({ status: 503, body: '' });
  });
  // Tiles baked on this machine need no network.
  await page.route('**/map/**', async route => {
    const tile = Bun.file(resolve(root, `${process.env.MAP_DIR ?? 'scripts/miniature/out/map'}${new URL(route.request().url()).pathname.slice(4)}`));
    return await tile.exists() ? route.fulfill({ contentType: 'image/avif', body: Buffer.from(await tile.arrayBuffer()) }) : route.continue();
  });
  await page.goto(`http://localhost:${server.port}/`);
  await run(page, 3000);
  return { page, context };
}

async function save(page: Page, name: string) {
  // The rest of TTC is not staged, and the app says so.
  await page.addStyleTag({ content: '[data-testid="ttc-status"]{display:none!important}' });
  await run(page, 250);
  const file = resolve(pictures, 'screens', name);
  await sharp(await page.screenshot()).webp({ quality: 84, effort: 6 }).toFile(file);
}

async function openTrip(page: Page) {
  const trip = page.locator('[data-testid="start-legacy:toTbilisi"]');
  if (!await trip.count()) {
    await page.locator('[data-testid="card-direction-toggle"]').first().click();
    await run(page, 1000);
  }
  await trip.first().click();
  await run(page, 6000);
  // Sharp tiles come from the network, on real time.
  await page.waitForTimeout(3000);
  await run(page, 1000);
}

async function phone(lang: Language, mode: Mode) {
  const { page, context } = await openApp({ lang, theme: 'hillside', mode, width: 390, height: 800, scale: 2 });
  await openTrip(page);
  await save(page, `${lang}/buses-${mode}.webp`);
  await page.getByRole('tab').nth(1).click();
  await run(page, 2500);
  await save(page, `${lang}/timetable-${mode}.webp`);
  await context.close();
}

async function tripList(lang: Language, mode: Mode) {
  const { page, context } = await openApp({ lang, theme: 'hillside', mode, width: 390, height: 800, scale: 2 });
  await page.evaluate(({ trips, cache }) => {
    const key = '@kojori_favorites_v1';
    const state = JSON.parse(localStorage.getItem(key)!);
    state.favorites.push(...trips);
    localStorage.setItem(key, JSON.stringify(state));
    for (const [name, value] of Object.entries(cache)) localStorage.setItem(name, value);
  }, storedTrips(lang));
  await page.reload();
  await run(page, 4500);
  await page.waitForTimeout(3000);
  await save(page, `${lang}/trips-${mode}.webp`);
  await context.close();
}

/** Shindisi Center, where five lines leave for Freedom Square. */
const SHINDISI = '1:3645';
const FREEDOM_SQUARE = '3639';

/** The map of stops to get off at, with Freedom Square looked at and not taken yet. */
async function exitMap(lang: Language, mode: Mode) {
  const { page, context } = await openApp({ lang, theme: 'hillside', mode, width: 390, height: 800, scale: 2 });
  await page.evaluate(trip => {
    localStorage.setItem('@kojori_favorites_v1', JSON.stringify({ version: 2, favorites: [trip], selectedId: trip.id }));
    const key = '@kojori_settings_v2';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), launchBehavior: 'remember' }));
  }, readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi);
  await page.reload();
  await run(page, 4500);
  await page.getByTestId('exit-choose').first().click();
  await run(page, 1000);
  // What was typed leads the map to the place.
  await page.getByTestId('exit-search').fill(FREEDOM_SQUARE);
  await run(page, 1000);
  await page.getByTestId('exit-on-map').click();
  await run(page, 2000);
  const sign = await page.getByTestId('exit-map').getByRole('button', { name: new RegExp(`, #${FREEDOM_SQUARE}$`) }).boundingBox();
  if (!sign) throw new Error('Freedom Square is not on the map');
  await page.touchscreen.tap(sign.x + sign.width / 2, sign.y + sign.height * 0.75);
  await run(page, 2000);
  await page.getByTestId('exit-take').waitFor();
  // Sharp tiles come from the network, on real time.
  await page.waitForTimeout(3000);
  await run(page, 1000);
  await save(page, `${lang}/exit-${mode}.webp`);
  await context.close();
}

/** One screen, cut into six strips, each in a theme of its own, day and night in turn. */
async function looks(lang: Language) {
  const [width, height, scale] = [1176, 660, 1.5];
  const strips = await Promise.all(THEME_IDS.map(async (theme, i) => {
    const { page, context } = await openApp({ lang, theme, mode: i % 2 ? 'dark' : 'light', width, height, scale });
    await openTrip(page);
    // The code for a phone would lead to this script's own server.
    await page.addStyleTag({ content: '[data-testid="ttc-status"],[data-testid="take-along"]{display:none!important}' });
    await run(page, 250);
    const strip = width / THEME_IDS.length;
    const input = await page.screenshot({ clip: { x: i * strip, y: 0, width: strip, height } });
    await context.close();
    return { input, left: i * strip * scale, top: 0 };
  }));
  await sharp({ create: { width: width * scale, height: height * scale, channels: 3, background: '#000' } })
    .composite(strips).webp({ quality: 84, effort: 6 }).toFile(resolve(pictures, 'screens', `${lang}/looks.webp`));
}

/* ---------- The hills ---------- */
/** As in src/components/start-landscape.tsx, for a wide page. The fortress stands at the right edge. */
const PAGE_WIDTH = 1920;
function hills(mode: Mode) {
  const width = PAGE_WIDTH;
  const paint = landscapeColors({ theme: 'hillside', mode, ...THEMES.hillside[mode] });
  const { far, middle, near, detail, windows } = startLandscape('hillside', width);
  const fades = (['far', 'middle', 'near'] as const).map(hill =>
    `<linearGradient id="${hill}" x1="0" y1="0" x2="0" y2="1"><stop offset=".2" stop-color="${paint[hill]}"/><stop offset="1" stop-color="${paint.mist[hill]}"/></linearGradient>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${360 - width} 0 ${width} ${HILLS_HEIGHT}"><defs>${fades.join('')}</defs>`
    + `<path d="${far}" fill="url(#far)"/><path d="${middle}" fill="url(#middle)"/>`
    + (paint.windows ? `<path d="${windows}" fill="${paint.windows}" fill-opacity=".85"/>` : '')
    + `<path d="${near}" fill="url(#near)"/>`
    + (detail ?? []).map(({ path, strokeWidth }) => `<path d="${path}" fill="none" stroke="${paint.detail}" stroke-width="${strokeWidth}" stroke-linecap="round"/>`).join('')
    + '</svg>\n';
}

function stars() {
  const { stars: colour } = landscapeColors({ theme: 'hillside', mode: 'dark', ...THEMES.hillside.dark });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${360 - PAGE_WIDTH} 0 ${PAGE_WIDTH} ${SKY_HEIGHT}"><path d="${startStars(PAGE_WIDTH)}" fill="${colour}"/></svg>\n`;
}

try {
  if (!onlyExit) {
    await writeFile(resolve(pictures, 'stars.svg'), stars());
    for (const mode of ['light', 'dark'] as const) await writeFile(resolve(pictures, `hills-${mode}.svg`), hills(mode));
  }
  for (const lang of Object.keys(LANGUAGES) as Language[]) {
    await mkdir(resolve(pictures, 'screens', lang), { recursive: true });
    await Promise.all([exitMap(lang, 'light'), exitMap(lang, 'dark')]);
    if (!onlyExit) {
      await Promise.all([phone(lang, 'light'), phone(lang, 'dark'), tripList(lang, 'light'), tripList(lang, 'dark')]);
      await looks(lang);
    }
    console.log(`${lang} ✓`);
  }
} finally {
  await browser.close();
  await server.stop(true);
}
process.exit(0);
