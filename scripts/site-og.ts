/**
 * Renders the website's share picture, site/img/og.png (1200×630), in the app's
 * HILLSIDE look: the logo, the name, the page's headline and a piece of the
 * illustrated map around the old town. Needs Google Chrome and the bake's
 * playwright-core and sharp (`bun install` in scripts/miniature once).
 *
 *   bun scripts/site-og.ts
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from './miniature/node_modules/playwright-core';
import sharp from './miniature/node_modules/sharp';

const root = resolve(import.meta.dir, '..');
const out = resolve(root, 'site/img/og.png');
const WIDTH = 1200;
const HEIGHT = 630;

// Day artwork, level 4 (half a pixel per metre): the Mtkvari through the old town,
// Narikala's ridge and the bend at Metekhi. Tiles are 768 px plus 2 px of bleed.
const TILE = 768;
const BLEED = 2;
const LEVEL = 4;
const COLUMNS = [9, 10, 11, 12];
const ROWS = [7, 8, 9];
const SCALE = 0.46;
const CENTER = { column: 10.8, row: 8.3 }; // in tiles, at the middle of the map window
const MAP = { left: 628, top: 30, width: 542, height: 570 };

const logo = await readFile(resolve(root, 'site/img/icon.svg'), 'utf8');
const tile = (column: number, row: number) => {
  const size = (TILE + BLEED * 2) * SCALE;
  const left = MAP.width / 2 + (column - CENTER.column) * TILE * SCALE - BLEED * SCALE;
  const top = MAP.height / 2 + (row - CENTER.row) * TILE * SCALE - BLEED * SCALE;
  const src = `file://${resolve(root, `assets/scene/day/art/${LEVEL}_${column}_${row}.avif`)}`;
  return `<img src="${src}" style="left:${left}px;top:${top}px;width:${size}px;height:${size}px" alt="">`;
};

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Nunito Sans'; src: url(file://${resolve(root, 'site/fonts/nunito-sans.woff2')}); }
  :root {
    --bg: #fbf6ea; --surface: #fffdf7; --surface-high: #f3ecdb; --border: #e3dac5;
    --text: #143f38; --text-dim: #46645c; --text-faint: #5f766d; --primary: #cf4325; --live: #0d7a66;
    --display: 'Nunito Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    --sans: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
  body { position: relative; background: var(--bg); color: var(--text); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
  .copy { position: absolute; left: 72px; top: 64px; bottom: 58px; width: 520px; display: flex; flex-direction: column; }
  .brand { display: flex; align-items: center; gap: 18px; font: 800 46px/1 var(--display); letter-spacing: -0.02em; }
  .brand svg { width: 76px; height: 76px; flex: none; filter: drop-shadow(0 6px 14px rgba(20, 63, 56, .18)); }
  h1 { margin: 54px 0 0; font: 800 82px/0.98 var(--display); letter-spacing: -0.035em; }
  h1 em { font-style: normal; color: var(--primary); }
  p { margin: 26px 0 0; color: var(--text-dim); font: 500 25px/1.38 var(--sans); }
  .foot { margin-top: auto; display: flex; align-items: center; gap: 12px; color: var(--text-faint); font: 600 21px/1 var(--sans); }
  .foot i { width: 10px; height: 10px; border-radius: 50%; background: var(--live); box-shadow: 0 0 0 5px color-mix(in srgb, var(--live) 22%, transparent); }
  .map {
    position: absolute; left: ${MAP.left}px; top: ${MAP.top}px; width: ${MAP.width}px; height: ${MAP.height}px;
    overflow: hidden; border-radius: 40px; background: var(--surface-high);
    box-shadow: 0 0 0 8px color-mix(in srgb, var(--surface-high) 80%, transparent), 0 30px 60px -30px rgba(20, 63, 56, .45);
  }
  .map img { position: absolute; display: block; }
  .map::after { content: ''; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px rgba(20, 63, 56, .12); }
  .credit { position: absolute; right: 16px; bottom: 12px; padding: 3px 8px; border-radius: 999px; background: rgba(255, 253, 247, .82); color: var(--text-dim); font: 600 12px/1.2 var(--sans); }
</style></head><body>
  <div class="copy">
    <div class="brand">${logo}Gzaap</div>
    <h1>Your bus,<br><em>to the minute.</em></h1>
    <p>Live departures, offline timetables and a live map for buses, metro and cable cars in Tbilisi.</p>
    <div class="foot"><i></i>gzaap.whekin.dev · free, no account, no ads</div>
  </div>
  <div class="map">
    ${ROWS.flatMap(row => COLUMNS.map(column => tile(column, row))).join('\n    ')}
    <span class="credit">© OpenStreetMap contributors</span>
  </div>
</body></html>`;

const dir = await mkdtemp(join(tmpdir(), 'gzaap-og-'));
const page = join(dir, 'og.html');
await writeFile(page, html);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  // Local files only: nothing on this page goes to the network.
  await tab.route(url => !url.href.startsWith('file:'), route => route.abort());
  await tab.goto(`file://${page}`);
  await tab.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0));
  await tab.evaluate(() => document.fonts.ready);
  // A palette keeps the file small enough for chat apps' link previews.
  const shot = await tab.screenshot();
  await sharp(shot).png({ palette: true, quality: 92, effort: 10 }).toFile(out);
  console.log(`Share picture ready: ${out}`);
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
