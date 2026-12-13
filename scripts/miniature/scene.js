import * as THREE from 'three';
import { DEM, GROUND, HILLS, ORIGIN } from './extent.js';
import { landmarks } from './landmarks.js';

export const LAT0 = ORIGIN.lat, LON0 = ORIGIN.lon, KX = ORIGIN.mPerLon, KY = ORIGIN.mPerLat;
export const P = (lat, lon) => [(lon - LON0) * KX, (lat - LAT0) * KY];
// Randomness hangs on a thing's identity, never on drawing order, so neighbouring chunks agree at their seam.
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const at2 = (i, j, salt = 0) => rng(Math.imul(i + 4096, 73856093) ^ Math.imul(j + 4096, 19349663) ^ Math.imul(salt + 1, 83492791));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const C = s => new THREE.Color().setStyle(s, THREE.LinearSRGBColorSpace);
const mix = (a, b, t) => C(a).lerp(C(b), t);

// The picture plane: x runs east in metres, v runs down the picture in metres at scale 1.
export const PITCH = 42 * Math.PI / 180, BASE = 420, LIFT = 1.4, LM = 1.5;
/** 0 in the city, 1 in the hills: houses, roads and trees grow a little where the rider zooms out further. */
export const rural = (x, y) => (1 - smooth(...HILLS.east, x)) * (1 - smooth(...HILLS.north, y));

// Every colour in the picture. All looks share one model; `snow` is the colour of snow on trees and roofs, `party` adds the New Year lights. `tint` dims what is handmade to fit the light.
export const LOOKS = {
  day: {
    tint: '#ffffff', sky: ['#8fd0dc', '#ffe3b8'], haze: '#ffe2b4', far: ['#e2b98f', '#c99a78'], sun: '#fff0cf', sunI: 2.35, amb: '#d3cdf0', ground2: '#ffe0b0', ambI: 1.75,
    town: '#f3d7a6', grass: '#b9c96a', meadow: '#c9cf72', park: '#93b957', wood: '#7ea552', farm: '#d8c477', rock: '#d7b88c', paved: '#f8e6c3', water: '#3fa7ad', waterHi: '#8fd6cf', bare: '#d9c08a',
    main: '#fff8e4', side: '#fdebc4', path: '#eed9a4', edge: '#cfa267', rail: '#b58a63',
    walls: ['#ffe2ae', '#fbd08e', '#fff0d2', '#f7b980', '#f2a274', '#ffe9c4', '#e9cfae', '#b9ccb4'], roofs: ['#e07a4e', '#d9663f', '#ea8c58', '#cf6a48', '#e39a62', '#bf6248', '#dd7248'], odd: ['#6aa39a', '#93a7ab', '#a9755a'], flat: ['#fdeac8', '#f6dcb4', '#eedcc4', '#f3c9a0'],
    pine: ['#2f7a59', '#3a8a5c', '#479760', '#286c52'], leaf: ['#74ab4d', '#8fbd52', '#5f9c4e', '#a9c653', '#e0b245'], trunk: '#7a4a2c', win: '#9c7a72', winLit: 0,
  },
  evening: {
    tint: '#b7a3c4', sky: ['#1b2c55', '#e88f74'], haze: '#6d5a86', far: ['#4d4a7c', '#37406f'], sun: '#ffa070', sunI: 1.9, amb: '#8a97e0', ground2: '#6a5a9a', ambI: 2.35,
    town: '#8f7a8c', grass: '#4c6a6a', meadow: '#56726a', park: '#3f6560', wood: '#33595a', farm: '#6f7470', rock: '#75687e', paved: '#a08a94', water: '#2b5f86', waterHi: '#f0a27f', bare: '#75707a',
    main: '#f7d6a6', side: '#c5a48f', path: '#8f8288', edge: '#4d4465', rail: '#5a4e6b',
    walls: ['#b89aa0', '#a88a98', '#c2a6a6', '#a67f88', '#977289', '#b5a0a8', '#8f8aa0', '#7c8c9a'], roofs: ['#8f4650', '#84404e', '#9c5252', '#7a3f50', '#95585a', '#6d3a4c', '#8a4a52'], odd: ['#3a5c74', '#50607c', '#5c4458'], flat: ['#8d8096', '#80768e', '#777088'],
    pine: ['#173f4a', '#1e4a50', '#255352', '#133644'], leaf: ['#3a5e54', '#466a54', '#30554f', '#587058', '#7c6a50'], trunk: '#4a3440', win: '#3a3350', winLit: .7,
  },
};

// Winter comes twice, at dusk and by night, and each has ground with and without snow: the picture is put together
// from the two along the snow line (`snowAlong` in index.html), so they may differ in colour only, never in light or shape.
const WINTER = {
  dusk: {
    tint: '#efeaf6', sky: ['#24406f', '#f3b09a'], haze: '#b9b5d6', far: ['#a9acd0', '#8791bd'], sun: '#ffe2c8', sunI: 1.72, amb: '#b9cbf4', ground2: '#d6d2f0', ambI: 1.98,
    water: '#4f8fb4', waterHi: '#bfe0ec', edge: '#9a9bb8', rail: '#8d88a4', party: true, winLit: .7, win: '#4a4560',
    walls: ['#e9c7a0', '#dba981', '#f0d9ba', '#cf9478', '#c17f6c', '#e6d0b4', '#c3b7b4', '#9db0b6'], trunk: '#6a5654',
  },
  night: {
    tint: '#aea9c4', sky: ['#141d3f', '#5a5c96'], haze: '#4a5288', far: ['#4d558a', '#39427a'], sun: '#c9d2f4', sunI: 1.4, amb: '#9aa2d2', ground2: '#7a749c', ambI: 2.05,
    water: '#2a4f80', waterHi: '#8fa6d0', edge: '#4d5080', rail: '#57587c', party: true, winLit: .74, win: '#33335c',
    walls: ['#b89e9f', '#a98b93', '#c2aaa9', '#a57e84', '#967486', '#b3a2aa', '#918ea6', '#7f8ea0'], trunk: '#453f5c',
  },
};
Object.assign(LOOKS, {
  winterbare: {
    ...WINTER.dusk, town: '#bda273', grass: '#a59a64', meadow: '#ab985f', park: '#a3a874', wood: '#978c68', farm: '#bda677', rock: '#b8a48e', paved: '#dccbb0', bare: '#c2a97e',
    main: '#f6e9d8', side: '#ecdcc6', path: '#d8c8aa', edge: '#a8927f',
    roofs: ['#cf7a58', '#c66c4c', '#d88a62', '#bd6850', '#d09468'], odd: ['#6d9690', '#8c9ca4', '#a07464'], flat: ['#e6d8c6', '#dccbb6', '#e2d3c2'],
    pine: ['#2f7468', '#3a8274', '#4a9080', '#276860'], leaf: ['#9a8474', '#a8917c', '#8b786c', '#b09a82', '#a07f68'],
  },
  winter: {
    ...WINTER.dusk, town: '#dfe4ee', grass: '#eef3f8', meadow: '#f3f6fa', park: '#e4edf4', wood: '#d3e0ea', farm: '#eaeff5', rock: '#b9bccd', paved: '#d5d9e6', bare: '#dcdfe8',
    main: '#c9b8b4', side: '#dcd5d8', path: '#e2e2ea',
    roofs: ['#f4f8fc', '#eaf1f8', '#f8fbfe', '#e4edf6', '#f0f5fa'], odd: ['#e2ebf4', '#dfe8f2', '#ecf2f8'], flat: ['#eef3f9', '#e6edf5', '#f2f6fb'],
    pine: ['#2f7468', '#3a8274', '#4a9080', '#276860'], leaf: ['#8f8c92', '#a39c9c', '#837f8a', '#aca5a2', '#97908f'], snow: '#f4f8fd',
  },
  winternightbare: {
    ...WINTER.night, town: '#75696c', grass: '#68685f', meadow: '#6f6c60', park: '#5c6a66', wood: '#57605f', farm: '#787472', rock: '#706a7e', paved: '#938a98', bare: '#7a7478',
    main: '#f0cfa2', side: '#b9a294', path: '#87808a',
    roofs: ['#8a4f55', '#834953', '#965b57', '#7a4556', '#8f6060'], odd: ['#47637a', '#566580', '#5f4c60'], flat: ['#8b8396', '#80798e', '#85809a'],
    pine: ['#1f4f58', '#265a5e', '#2d6262', '#1b4652'], leaf: ['#5f5862', '#6a626a', '#57515c', '#726a70', '#655a62'],
  },
  winternight: {
    ...WINTER.night, town: '#8a8fa8', grass: '#9fa6c0', meadow: '#a8aec6', park: '#949cb8', wood: '#8089a8', farm: '#9ca3bc', rock: '#787b98', paved: '#9195ae', bare: '#8e93ac',
    main: '#e8c79c', side: '#b5a5ae', path: '#979bb2',
    roofs: ['#bcc3da', '#b2bad4', '#c2c9de', '#aab3cf', '#b7bed7'], odd: ['#adb6d0', '#b4bcd5', '#a8b1cc'], flat: ['#b2b9d2', '#a9b1cc', '#babfd7'],
    pine: ['#1f4f58', '#265a5e', '#2d6262', '#1b4652'], leaf: ['#62677f', '#6d7288', '#5b6078', '#777c90', '#666b80'], snow: '#bec6de',
  },
});

async function loadDem() {
  const { x0: X0, x1: X1, y0: Y0, y1: Y1 } = DEM, W = (X1 - X0 + 1) * 256, H = (Y1 - Y0 + 1) * 256;
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  await Promise.all(Array.from({ length: (X1 - X0 + 1) * (Y1 - Y0 + 1) }, async (_, i) => {
    const x = X0 + i % (X1 - X0 + 1), y = Y0 + Math.floor(i / (X1 - X0 + 1));
    const bmp = await createImageBitmap(await (await fetch(`data/dem/${x}_${y}.png`)).blob(), { colorSpaceConversion: 'none' });
    g.drawImage(bmp, (x - X0) * 256, (y - Y0) * 256);
  }));
  const d = g.getImageData(0, 0, W, H).data; let h = new Float32Array(W * H);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
  const blur = r => { // separable box blur, twice, to lose building bumps
    for (let k = 0; k < 2; k++) for (const [n, m, sn, sm] of [[H, W, W, 1], [W, H, 1, W]]) {
      const o = new Float32Array(h.length);
      for (let a = 0; a < n; a++) { let s = 0; const at = b => h[a * sn + clamp(b, 0, m - 1) * sm]; for (let b = -r; b <= r; b++) s += at(b); for (let b = 0; b < m; b++) { o[a * sn + b * sm] = s / (2 * r + 1); s += at(b + r + 1) - at(b - r); } }
      h = o;
    }
  };
  blur(4);
  const N = 2 ** 14 * 256;
  return (x, y) => {
    const lon = LON0 + x / KX, lat = (LAT0 + y / KY) * Math.PI / 180;
    const u = clamp((lon + 180) / 360 * N - X0 * 256 - .5, 0, W - 2), v = clamp((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * N - Y0 * 256 - .5, 0, H - 2);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * W + i;
    return lerp(lerp(h[k], h[k + 1], a), lerp(h[k + W], h[k + W + 1], a), b);
  };
}

let cache;
export async function load() {
  return cache ??= (async () => {
    const [dem, data, routes] = await Promise.all([loadDem(), fetch('data/scene.json').then(r => r.json()), fetch('data/route-m.json').then(r => r.json())]);
    for (const list of [data.area, data.line, data.build]) for (const o of list) o.b = o.r.map(bbox).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    return { dem, data, routes };
  })();
}

const bbox = r => { let a = [1e9, 1e9, -1e9, -1e9]; for (const [x, y] of r) { a[0] = Math.min(a[0], x); a[1] = Math.min(a[1], y); a[2] = Math.max(a[2], x); a[3] = Math.max(a[3], y); } return a; };
const areaOf = r => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };
const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/** Grows flat-coloured triangles; one mesh per material keeps the whole town in a few draws. */
export class Soup {
  constructor() { this.p = []; this.c = []; this.u = []; }
  tri(a, b, c, col, ua = [0, 0], ub = [0, 0], uc = [0, 0], ca = col, cb = col, cc = col) { this.p.push(...a, ...b, ...c); for (const k of [ca, cb, cc]) this.c.push(k.r, k.g, k.b); this.u.push(...ua, ...ub, ...uc); }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  mesh(mat) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.computeVertexNormals();
    const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o;
  }
}

function obb(r) {
  let best; for (let i = 0; i < r.length - 1; i++) {
    const a = Math.atan2(r[i + 1][1] - r[i][1], r[i + 1][0] - r[i][0]), co = Math.cos(a), si = Math.sin(a); let q = [1e9, 1e9, -1e9, -1e9];
    for (const [x, y] of r) { const u = x * co + y * si, v = -x * si + y * co; q = [Math.min(q[0], u), Math.min(q[1], v), Math.max(q[2], u), Math.max(q[3], v)]; }
    const s = (q[2] - q[0]) * (q[3] - q[1]); if (!best || s < best.s) best = { s, a, q };
  }
  const { a, q } = best, co = Math.cos(a), si = Math.sin(a), w = (u, v) => [u * co - v * si, u * si + v * co];
  return { s: best.s, w: q[2] - q[0], d: q[3] - q[1], pts: [w(q[0], q[1]), w(q[2], q[1]), w(q[2], q[3]), w(q[0], q[3])] };
}

function windowTextures(look) {
  const K = 8, S = 32, mk = fn => { const c = new OffscreenCanvas(K * S, K * S), g = c.getContext('2d'); fn(g); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return t; };
  const r = rng(77), lit = Array.from({ length: K * K }, () => r() < look.winLit);
  const each = f => { for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) f(i * S + 9, j * S + 8, 14, 18, lit[i * K + j]); };
  return {
    map: mk(g => { g.fillStyle = '#fff'; g.fillRect(0, 0, K * S, K * S); each((x, y, w, h) => { g.fillStyle = look.win; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.fillRect(x - 2, y + h, w + 4, 2); }); }),
    glow: mk(g => { g.fillStyle = '#000'; g.fillRect(0, 0, K * S, K * S); each((x, y, w, h, on) => { if (on) { g.fillStyle = r() < .75 ? '#ffc56b' : '#ffe2a0'; g.fillRect(x, y, w, h); } }); }),
  };
}

/**
 * Builds one rectangle of the world.
 * @param chunk { x0, x1, v0, v1 } in picture metres
 */
export async function build(chunk, lookName = 'day') {
  const { dem, data, routes } = await load(), look = LOOKS[lookName], T = THREE, sp = Math.sin(PITCH), cp = Math.cos(PITCH);
  const H = (x, y) => (dem(x, y) - BASE) * LIFT, plane = (x, y, h = 0) => [x, -(y * sp + (H(x, y) + h) * cp)];
  // Which ground can appear here? Tall things below the frame reach up into it, shadows fall up and right.
  const B = [1e9, 1e9, -1e9, -1e9]; let hs = 0, hn = 0;
  for (let x = Math.floor(chunk.x0 / 60) * 60 - 240; x <= chunk.x1 + 120; x += 60) for (let y = GROUND.south; y <= GROUND.north; y += 60) { const v = plane(x, y)[1]; if (v < chunk.v0 - 120 || v > chunk.v1 + 520) continue; B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], y); B[2] = Math.max(B[2], x); B[3] = Math.max(B[3], y); hs += H(x, y); hn++; }
  const step = 9; B[0] = Math.floor(B[0] / step - 4) * step; B[1] = Math.floor(B[1] / step - 8) * step; B[2] = Math.ceil(B[2] / step + 4) * step; B[3] = Math.ceil(B[3] / step + 8) * step;
  const meets = b => b[0] < B[2] && b[2] > B[0] && b[1] < B[3] && b[3] > B[1], hits = r => meets(bbox(r));
  const W = B[2] - B[0], D = B[3] - B[1], R = Math.min(3, 8000 / Math.max(W, D)), center = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2];
  const cv = () => { const c = new OffscreenCanvas(Math.ceil(W * R), Math.ceil(D * R)), g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(R, 0, 0, -R, -B[0] * R, B[3] * R); g.lineJoin = g.lineCap = 'round'; return [c, g]; };
  const trace = (g, r, close) => { r.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (close) g.closePath(); };
  const fill = (g, o, color) => { g.beginPath(); for (const r of [...o.r, ...o.h]) trace(g, r, true); g.fillStyle = color; g.fill('evenodd'); };
  let rand = rng(1); const pick = a => a[Math.floor(rand() * a.length)];
  const areas = data.area.filter(o => meets(o.b)), lines = data.line.filter(o => meets(o.b)), homes = data.build.filter(o => meets(o.b));

  // --- the ground, painted as a flat map and draped over the hills
  const [gc, g] = cv(), ruralMix = (a, b, at) => mix(a, b, rural(...at)).getStyle(T.LinearSRGBColorSpace);
  { // grass turns into meadow towards the hills; one pixel per cell, blown up smoothly
    const cell = 100, i0 = Math.floor(B[0] / cell) - 1, j0 = Math.floor(B[1] / cell) - 1, w = Math.ceil(B[2] / cell) + 1 - i0, h = Math.ceil(B[3] / cell) + 1 - j0, c = new OffscreenCanvas(w, h), q = c.getContext('2d');
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { q.fillStyle = ruralMix(look.grass, look.meadow, [(i0 + i + .5) * cell, (j0 + j + .5) * cell]); q.fillRect(i, j, 1, 1); }
    g.imageSmoothingQuality = 'high'; g.drawImage(c, i0 * cell, j0 * cell, w * cell, h * cell); }
  const cells = (size, pad, f) => { for (let i = Math.floor((B[0] - pad) / size); i * size < B[2] + pad; i++) for (let j = Math.floor((B[1] - pad) / size); j * size < B[3] + pad; j++) f(i, j, at2(i, j, size)); };
  cells(150, 220, (i, j, q) => { g.globalAlpha = .16; g.fillStyle = q() < .5 ? look.park : look.farm; g.beginPath(); g.ellipse((i + q()) * 150, (j + q()) * 150, 40 + q() * 160, 25 + q() * 90, q() * 3, 0, 7); g.fill(); }); g.globalAlpha = 1;
  const mid = o => { const b = bbox(o.r[0]); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
  const kind = o => { const t = o.t; if (t.natural === 'water' || t.waterway === 'riverbank') return 9; if (t.leisure === 'pitch') return Math.abs(areaOf(o.r[0])) > 2500 ? 10 : 7; if (t.landuse === 'railway' || t.landuse === 'brownfield') return 8; if (t.landuse === 'garages' || t.landuse === 'military' || t.landuse === 'religious') return 1; if (t.landuse === 'residential' || t.landuse === 'commercial' && rural(...mid(o)) < .5 || t.landuse === 'retail' || t.landuse === 'construction' || t.landuse === 'education' || t.landuse === 'industrial' || t.landuse === 'institutional') return 1; if (t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'grass' || t.landuse === 'greenery' || t.landuse === 'flowerbed' || t.landuse === 'cemetery' || t.landuse === 'recreation_ground') return 3; if (t.natural === 'wood' || t.landuse === 'forest') return 4; if (t.natural === 'scrub' || t.natural === 'heath') return 5; if (t.landuse === 'farmland' || t.landuse === 'orchard' || t.landuse === 'allotments' || t.landuse === 'vineyard' || t.landuse === 'farmyard') return 2; if (t.landuse === 'quarry' || t.landuse === 'landfill' || t.natural === 'bare_rock' || t.natural === 'scree' || t.natural === 'sand') return 6; if (t.highway === 'pedestrian' || t.amenity === 'parking' || ['apron', 'runway', 'taxiway', 'helipad'].includes(t.aeroway) || t.man_made === 'bridge') return 7; return 0; };
  const paint = { 1: look.town, 2: look.farm, 3: look.park, 4: look.wood, 5: look.grass, 6: look.rock, 7: look.paved, 8: look.bare, 9: look.water, 10: mix(look.park, look.grass, .45).getStyle(T.LinearSRGBColorSpace) };
  for (const k of [1, 2, 5, 3, 4, 8, 6, 7, 10, 9]) for (const o of areas) if (kind(o) === k) { fill(g, o, k === 1 ? ruralMix(look.town, look.meadow, mid(o)) : paint[k]); if (k === 10) { g.strokeStyle = look.main; g.globalAlpha = .7; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1; } }
  // Airfields: wide strips with a dashed line down the middle.
  const strips = lines.filter(o => o.t.aeroway === 'runway' || o.t.aeroway === 'taxiway').sort((a, b) => (a.t.aeroway === 'runway') - (b.t.aeroway === 'runway')), asphalt = mix(look.paved, look.rail, .22).getStyle(T.LinearSRGBColorSpace);
  g.lineCap = 'butt'; for (const { r, t } of strips) { const wide = t.aeroway === 'runway' ? 50 : 20; for (const q of r) { g.beginPath(); trace(g, q); g.strokeStyle = asphalt; g.lineWidth = wide; g.stroke(); g.strokeStyle = look.main; g.lineWidth = wide / 22; g.setLineDash([wide * .6, wide * .5]); g.stroke(); g.setLineDash([]); } } g.lineCap = 'round';
  // Railways: a dark bed with light sleepers.
  const rails = lines.filter(o => ['rail', 'narrow_gauge', 'disused'].includes(o.t.railway) && !(o.t.tunnel && o.t.tunnel !== 'no'));
  g.lineCap = 'butt'; for (const [color, width, dash] of [[look.rail, 3.6, []], [look.paved, 2, [1.5, 3]]]) { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); for (const o of rails) for (const q of o.r) { g.beginPath(); trace(g, q); g.stroke(); } } g.setLineDash([]); g.lineCap = 'round';
  const cls = (t, u = 0) => { if (t.tunnel && t.tunnel !== 'no') return null; const h = (t.highway ?? '').replace('_link', ''); if (['motorway', 'trunk', 'primary'].includes(h)) return [13, 'main']; if (h === 'secondary') return [11, 'main']; if (h === 'tertiary') return [9.5, 'main']; if (h === 'unclassified') return [lerp(6.2, 7.6, u), 'side']; if (['residential', 'living_street', 'pedestrian', 'road'].includes(h)) return [lerp(6.2, 4.6, u), 'side']; if (h === 'service') return [3.4, 'side']; if (['footway', 'path', 'track', 'steps', 'cycleway'].includes(h)) return [1.8, 'path']; return null; };
  // Long roads change width along the way, so they are cut where the zone changes.
  const roads = []; for (const o of lines) { if (!cls(o.t)) continue; const b = o.b, flat = new Set([[0, 1], [0, 3], [2, 1], [2, 3]].map(([i, j]) => rural(b[i], b[j]))).size === 1; const parts = flat ? [o.r] : o.r.flatMap(r => r.slice(1).map((p, i) => [[r[i], p]])); for (const r of parts) { const [p, q] = [r[0][0], r[0].at(-1)], u = rural((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); roads.push({ o: { r, t: o.t }, c: cls(o.t, u), k: lerp(1, 1.7, u) }); } }
  roads.sort((a, b) => a.c[0] - b.c[0]); for (const k in routes) { const l = routes[k].line; for (let i = 1; i < l.length; i++) { const u = rural(...l[i]); if (u > 0) roads.unshift({ o: { r: [[l[i - 1], l[i]]], t: {} }, c: [7.6, 'side'], k: lerp(1, 1.7, u) }); } }
  for (const pass of ['edge', 'fill']) for (const { o, c: [w, name], k } of roads) { if (pass === 'edge' && name === 'path') continue; g.beginPath(); for (const r of o.r) trace(g, r); g.strokeStyle = pass === 'edge' ? look.edge : look[name]; g.lineWidth = w * k + (pass === 'edge' ? 2.4 * k : 0); g.stroke(); }
  for (const y of landmarks.yards) if (hits(y.ring)) { g.beginPath(); trace(g, y.ring, true); g.fillStyle = look.meadow; g.fill(); g.beginPath(); trace(g, y.lawn, true); g.fillStyle = look.park; g.fill(); g.strokeStyle = look.path; g.lineWidth = 3.4; for (const q of y.paths) { g.beginPath(); trace(g, q); g.stroke(); } }
  for (const o of lines) if (o.t.waterway === 'stream' || o.t.waterway === 'river') { g.beginPath(); for (const r of o.r) trace(g, r); g.strokeStyle = look.water; g.lineWidth = o.t.waterway === 'river' ? 10 : 2.5; if (!o.t.tunnel) g.stroke(); }

  { g.lineCap = 'round'; for (const o of areas) if (kind(o) === 9) { const b = bbox(o.r[0]); if ((b[2] - b[0]) * (b[3] - b[1]) < 20000) continue; g.save(); g.beginPath(); for (const r of [...o.r, ...o.h]) trace(g, r, true); g.clip('evenodd'); g.strokeStyle = look.waterHi; g.lineWidth = 1.8; cells(70, 40, (i, j, gl) => { const x = (i + gl()) * 70, y = (j + gl()) * 70, l = 8 + gl() * 26; g.globalAlpha = .25 + gl() * .4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + 3, x + l, y); g.stroke(); }); g.restore(); } g.globalAlpha = 1; }
  // --- river bed
  const [wc, wg] = cv(); wg.fillStyle = '#000'; wg.fillRect(B[0], B[1], W, D); for (const o of areas) if (kind(o) === 9) fill(wg, o, '#fff');
  const wd = wg.getImageData(0, 0, wc.width, wc.height).data;
  const px = (x, y) => (clamp(Math.floor((B[3] - y) * R), 0, gc.height - 1) * gc.width + clamp(Math.floor((x - B[0]) * R), 0, gc.width - 1)) * 4;
  const wet = (x, y) => wd[px(x, y)] > 128;
  const ground = (x, y) => H(x, y) - (wet(x, y) ? 5 : 0);

  const scene = new T.Scene();
  const nx = Math.round(W / step), ny = Math.round(D / step), tg = new T.PlaneGeometry(W, D, nx, ny); tg.rotateX(-Math.PI / 2);
  { const a = tg.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) + center[0], y = -a.getZ(i) + center[1]; a.setXYZ(i, x, ground(x, y), -y); } } tg.computeVertexNormals();
  const tex = new T.CanvasTexture(gc); tex.anisotropy = 16; tex.colorSpace = T.NoColorSpace;
  const land = new T.Mesh(tg, new T.MeshLambertMaterial({ map: tex })); land.receiveShadow = true; land.castShadow = true; scene.add(land);

  // --- buildings
  const win = windowTextures(look), walls = new Soup(), roofs = new Soup(), no = new Set(landmarks.skip);
  const V = (p, h) => [p[0], h, -p[1]];
  for (const o of homes) {
    let r = o.r[0]; if (no.has(o.id)) continue; const t = o.t; if (landmarks.owns(o)) continue; let A = Math.abs(areaOf(r)); if (A < 22) continue; rand = rng(o.id | 0);
    if (landmarks.clear.some(([x, y, rad]) => Math.hypot(r[0][0] - x, r[0][1] - y) < rad * LM)) continue;
    if (areaOf(r) < 0) r = [...r].reverse();
    const c = [r.slice(0, -1).reduce((s, p) => s + p[0], 0) / (r.length - 1), r.slice(0, -1).reduce((s, p) => s + p[1], 0) / (r.length - 1)];
    const u = rural(...c), vil = u > .5, k = A < 300 ? lerp(1, 1.6, u) : 1; if (k !== 1) r = r.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
    const lv = parseFloat(t['building:levels']) || (parseFloat(t.height) / 3.2) || (vil ? (A > 400 ? 2 : 1.4 + rand() * .7) : A < 60 ? 1.3 : A > 900 ? 4 : 2 + Math.floor(rand() * 2.4));
    const g0 = Math.min(...r.map(p => ground(...p))), h = Math.min(lv, 14) * 3.3 * 1.35 * Math.sqrt(k), top = Math.max(...r.map(p => ground(...p))) * .35 + g0 * .65 + h;
    const sty = landmarks.style(o, c); const wall = C(sty && !look.winLit ? sty.wall : pick(look.walls)).multiplyScalar(.94 + rand() * .1), dark = wall.clone().multiply(C('#d3b7b4'));
    const box = obb(r), neat = Math.abs(areaOf(r)) / box.s, pitched = sty ? !!sty.pitch : !o.h.length && A < (vil ? 700 : 620) && lv < 6.5 && neat > .62;
    const rp = rand(); const roof = sty && !look.snow ? C(sty.roof === 'grass' ? look.park : sty.roof).multiply(C(look.winLit ? '#8f86b0' : '#ffffff')) : C(rp < (vil ? .24 : .09) ? pick(look.odd) : pitched || A < 1300 ? pick(look.roofs) : pick(look.flat)).multiplyScalar(.94 + rand() * .1);
    let run = Math.floor(rand() * 8) * 4; const yards = k === 1 ? o.h.map(q => areaOf(q) > 0 ? [...q].reverse() : q) : [];
    for (const ring of [r, ...yards]) for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i], b = ring[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) continue; const cell = 4.2 * Math.sqrt(k), n = L > 3 ? Math.max(1, Math.round(L / cell)) : .12, s0 = run / 8, s1 = s0 + n / 8, f = Math.max(1, Math.round(lv)) / 8; run += 3;
      walls.tri(V(a, g0 - 4), V(b, g0 - 4), V(b, top), wall, [s0, -.06], [s1, -.06], [s1, f], dark, dark, wall); walls.tri(V(a, g0 - 4), V(b, top), V(a, top), wall, [s0, -.06], [s1, f], [s0, f], dark, wall, wall);
    }
    if (pitched) { // hipped roof on the tightest rectangle, with a little overhang
      let q = box.pts; const m0 = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], e = 1 + .9 / Math.sqrt(box.s) * 2; q = q.map(p => [m0[0] + (p[0] - m0[0]) * e, m0[1] + (p[1] - m0[1]) * e]);
      if (box.d > box.w) q = [q[1], q[2], q[3], q[0]]; const S = Math.min(box.w, box.d), Lg = Math.max(box.w, box.d), rise = S * .36, ins = Math.min(.5, S * .42 / Lg);
      const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], l = mid(q[0], q[3], .5), rr = mid(q[1], q[2], .5), A1 = mid(l, rr, ins), B1 = mid(l, rr, 1 - ins);
      const e0 = top - .2, T0 = top + rise; roofs.quad(V(q[0], e0), V(q[1], e0), V(B1, T0), V(A1, T0), roof); roofs.quad(V(q[2], e0), V(q[3], e0), V(A1, T0), V(B1, T0), roof); roofs.tri(V(q[1], e0), V(q[2], e0), V(B1, T0), roof); roofs.tri(V(q[3], e0), V(q[0], e0), V(A1, T0), roof);
    } else {
      const flat = q => q.slice(0, -1).map(p => new T.Vector2(...p)), all = [r, ...yards].flatMap(q => q.slice(0, -1)), tri = T.ShapeUtils.triangulateShape(flat(r), yards.map(flat));
      for (const [a, b, d] of tri) roofs.tri(V(all[a], top), V(all[b], top), V(all[d], top), roof);
      const rim = roof.clone().lerp(C('#ffffff'), look.winLit ? .12 : .45); for (let i = 0; i < r.length - 1; i++) { const a = r[i], b = r[i + 1], q = (p, t) => [p[0] + (c[0] - p[0]) * t, p[1] + (c[1] - p[1]) * t], t = Math.min(.12, 1.6 / Math.sqrt(A)); roofs.quad(V(a, top), V(b, top), V(b, top + 1.8), V(a, top + 1.8), rim); roofs.quad(V(a, top + 1.8), V(b, top + 1.8), V(q(b, t), top + 1.8), V(q(a, t), top + 1.8), rim); }
      if (A > 500) for (let i = 0; i < Math.min(7, A / 420); i++) { const u = rand() * .5, e = r[Math.floor(rand() * (r.length - 1))], m = [c[0] + (e[0] - c[0]) * u, c[1] + (e[1] - c[1]) * u], w = 2 + rand() * 3.4, hh = 2 + rand() * 2.4, cc = roof.clone().multiplyScalar(.86); if (!inside(m, r) || yards.some(q => inside(m, q))) continue; const z = [[-w, -w], [w, -w], [w, w], [-w, w]].map(d => [m[0] + d[0], m[1] + d[1]]); roofs.quad(...z.map(p => V(p, top + hh)), rim); for (let j = 0; j < 4; j++) roofs.quad(V(z[j], top), V(z[(j + 1) % 4], top), V(z[(j + 1) % 4], top + hh), V(z[j], top + hh), cc); }
    }
  }
  // parked cars, nose in on both sides of every aisle of a car park
  const ponds = areas.filter(o => kind(o) === 9), afloat = (x, y) => [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, b]) => ponds.some(o => inside([x + a, y + b], o.r[0])));
  for (const o of lines) if (o.t.service === 'parking_aisle') { const q = rng(o.id | 0), paints = ['#f4f1ea', '#d9dce0', '#4a5260', '#2f3640', '#b9483c', '#4f78a8', '#c9b48a', '#8f979f'].map(c => mix(c, look.town, .12)), pane = C(look.winLit ? '#2c2a44' : '#51606c'); for (const r of o.r) for (let i = 1; i < r.length; i++) { const [a, b] = [r[i - 1], r[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor((L - 4) / 3); for (let j = 0; j < n; j++) for (const side of [-1, 1]) { const here = q() < .74, c = paints[Math.floor(q() * 8)], wag = (q() - .5) * .8; if (!here) continue; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, t = 3.5 + j * 3, x = a[0] + ux * t - uy * side * (5.4 + wag), y = a[1] + uy * t + ux * side * (5.4 + wag); if (landmarks.clear.some(([cx, cy, rad]) => Math.hypot(x - cx, y - cy) < rad) || afloat(x, y)) continue; const g = ground(x, y) + .3, P = (l, w, h) => V([x - uy * l + ux * w, y + ux * l + uy * w], g + h), slab = (l0, l1, w, h0, h1, s, top) => { roofs.quad(P(l0, -w, h0), P(l0, w, h0), P(l0, w, h1), P(l0, -w, h1), s); roofs.quad(P(l1, w, h0), P(l1, -w, h0), P(l1, -w, h1), P(l1, w, h1), s); roofs.quad(P(l0, w, h0), P(l1, w, h0), P(l1, w, h1), P(l0, w, h1), s); roofs.quad(P(l1, -w, h0), P(l0, -w, h0), P(l0, -w, h1), P(l1, -w, h1), s); roofs.quad(P(l0, w, h1), P(l1, w, h1), P(l1, -w, h1), P(l0, -w, h1), top); }; slab(-2.3, 2.3, 1.02, 0, 1, c, c); slab(-1.5, 1, .9, 1, 1.75, pane, look.snow ? C('#f4f8fd') : c); } } }
  for (const o of lines) if (o.t.natural === 'cliff' && !o.r.some(r => r.some((p, i) => i && Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) > 160))) { const q = rng(o.id | 0), tone = [mix(look.rock, '#ffffff', .18), C(look.rock), mix(look.rock, '#8a7468', .3)]; for (const r of o.r) for (let i = 1; i < r.length; i++) { const [a, b] = [r[i - 1], r[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 7)), d = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; for (let j = 0; j < n; j++) { const e = (t, k) => [a[0] + (b[0] - a[0]) * t + d[0] * k, a[1] + (b[1] - a[1]) * t + d[1] * k], out = 4 + q() * 4, drop = 1 + q() * 2, u = e(j / n - .03, 0), v = e((j + 1) / n + .03, 0), w = e((j + 1) / n + .03, out), z = e(j / n - .03, out), hi = Math.max(ground(...u), ground(...v)) + .6 - drop * .3, lo = Math.min(ground(...w), ground(...z)) - 5, c = tone[Math.floor(q() * 3)]; roofs.quad(V(z, hi - drop), V(w, hi - drop), V(v, hi), V(u, hi), c); roofs.quad(V(z, lo), V(w, lo), V(w, hi - drop), V(z, hi - drop), c.clone().multiplyScalar(.93)); roofs.quad(V(w, lo), V(v, lo), V(v, hi), V(w, hi - drop), c); roofs.quad(V(u, lo), V(z, lo), V(z, hi - drop), V(u, hi), c); } } }
  scene.add(walls.mesh(new T.MeshLambertMaterial({ vertexColors: true, map: win.map, emissiveMap: win.glow, emissive: look.winLit ? '#ffffff' : '#000000', emissiveIntensity: 1 })));
  const solid = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide }); scene.add(roofs.mesh(solid));

  // --- woods: scattered only where the map has them, kept off roads and houses
  const [mc, mg] = cv(); mg.fillStyle = '#000'; mg.fillRect(B[0], B[1], W, D);
  for (const o of areas) { const k = kind(o); if (k === 4) fill(mg, o, o.t.leaf_type === 'needleleaved' ? '#f0f' : o.t.leaf_type === 'broadleaved' ? '#f08' : '#f00'); }
  for (const o of areas) { const k = kind(o); if (k === 3) fill(mg, o, '#0c0'); if (k === 5) fill(mg, o, '#060'); if (k === 7 || k === 8 || k === 9 || k === 10 || k === 6 || o.t.aeroway === 'aerodrome') fill(mg, o, '#000'); }
  mg.strokeStyle = '#000'; for (const { o, c: [w, n], k } of roads) { mg.beginPath(); for (const r of o.r) trace(mg, r); mg.lineWidth = n === 'path' ? 2 : w * k + (n === 'main' ? 15 : 9); mg.stroke(); }
  for (const k in routes) { mg.beginPath(); trace(mg, routes[k].line); mg.lineWidth = 30; mg.stroke(); }
  for (const [list, width] of [[rails, 14], [strips, 420]]) for (const o of list) for (const q of o.r) { mg.beginPath(); trace(mg, q); mg.lineWidth = width; mg.stroke(); }
  for (const o of homes) { fill(mg, o, '#000'); mg.lineWidth = 7; mg.beginPath(); trace(mg, o.r[0], true); mg.stroke(); }
  mg.fillStyle = '#000'; for (const y of landmarks.yards) { mg.beginPath(); trace(mg, y.ring, true); mg.fill(); } for (const [x, y, rad] of landmarks.clear) { mg.beginPath(); mg.arc(x, y, rad * LM, 0, 7); mg.fill(); }
  const md = mg.getImageData(0, 0, mc.width, mc.height).data, trees = [], s = 15;
  for (let j = Math.floor(B[1] / s); j * s < B[3]; j++) for (let i = Math.floor(B[0] / s); i * s < B[2]; i++) {
    const q = at2(i, j, 7), a = (i + (q() - .5) * 1.1) * s, b = (j + (q() - .5) * 1.1) * s; if (a < B[0] || a > B[2] || b < B[1] || b > B[3]) continue;
    const n = px(a, b), wood = md[n] > 128, gr = md[n + 1], c = q(); if (wood ? c < .93 : gr > 150 ? c < .3 : gr > 50 && c < .34) trees.push([a, b, wood ? 1 : .8, wood ? md[n + 2] : 0]);
  }
  for (const n of data.node) if (n.t.natural === 'tree' && hits([n.p, n.p])) trees.push([...n.p, .75]);
  for (const o of lines) if (o.t.natural === 'tree_row') for (const r of o.r) for (let i = 0; i < r.length - 1; i++) { const L = Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]); for (let d = 0; d < L; d += 11) trees.push([lerp(r[i][0], r[i + 1][0], d / L), lerp(r[i][1], r[i + 1][1], d / L), .72]); }
  let wide; { // gardens between village houses
    for (const o of homes) if (rural(...o.r[0][0]) > .5 && (rand = rng(o.id ^ 77))() < .9) for (let n = 0; n < 2; n++) { const b = bbox(o.r[0]), a = rand() * 7, d = 15 + rand() * 20, x = (b[0] + b[2]) / 2 + Math.cos(a) * d, y = (b[1] + b[3]) / 2 + Math.sin(a) * d; const i = px(x, y); if (md[i] || md[i + 1] || gardenOk(x, y)) trees.push([x, y, .5 + rand() * .2]); }
  }
  function gardenOk(x, y) { wide ??= roads.filter(q => q.c[0] > 3).flatMap(q => q.o.r.map(r => ({ r, b: bbox(r) }))); for (const { r, b } of wide) { if (x < b[0] - 9 || x > b[2] + 9 || y < b[1] - 9 || y > b[3] + 9) continue; for (let i = 0; i < r.length - 1; i++) { const [ax, ay] = r[i], [bx, by] = r[i + 1], t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0, 1); if (Math.hypot(x - lerp(ax, bx, t), y - lerp(ay, by, t)) < 9) return false; } } return true; }
  const cone = (r, h, y, seg = 6) => { const c = new T.ConeGeometry(r, h, seg).toNonIndexed(); c.translate(0, y + h / 2, 0); return c; };
  const join = list => { const p = []; for (const x of list) p.push(...x.attributes.position.array); const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(p, 3)); o.computeVertexNormals(); return o; };
  const pineG = join([cone(3.6, 7, 1.4), cone(2.9, 6.2, 5), cone(2, 5.6, 8.8)]), blob = (r, x, y, z) => { const i = new T.IcosahedronGeometry(r, 1); i.scale(1, .92, 1); i.translate(x, y, z); return i.index ? i.toNonIndexed() : i; };
  // Snow on every tier, a little proud of the green so that the edge of it shows under.
  const pineCap = join([cone(2.35, 4, 4.62), cone(2.0, 3.8, 7.62), cone(1.5, 3.9, 10.72)]);
  const leafG = join([blob(3.5, 0, 5.4, 0), blob(2.4, 1.7, 7.2, .5), blob(2.2, -1.6, 6.6, -.4)]);
  const leafy = (x, y) => rand() < rural(x, y) ? (Math.sin(x / 190) + Math.sin(y / 140 + 2) + rand() * 2.2) > 2.1 : rand() < .74, seed = t => rng(Math.imul(Math.round(t[0] * 10), 73856093) ^ Math.imul(Math.round(t[1] * 10), 19349663));
  const snow = C(look.snow ?? '#fff'), groups = { pine: [], leaf: [] }; for (const t of trees) { rand = seed(t); const own = leafy(t[0], t[1]), odd = rand(); groups[(t[3] > 200 ? odd < .06 : t[3] > 100 ? odd < .88 : own) ? 'leaf' : 'pine'].push(t); }
  for (const name of ['pine', 'leaf']) {
    const list = groups[name], mat = new T.MeshLambertMaterial({ flatShading: name === 'pine' }), im = new T.InstancedMesh(name === 'pine' ? pineG : leafG, mat, list.length), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
    list.forEach((t, i) => { const [x, y, k] = t; rand = seed(t); rand(); const f = k * lerp(1.35, 1.65, rural(x, y)) * (.72 + rand() * .55), col = C(pick(look[name])).multiplyScalar(.93 + rand() * .14); if (look.snow) col.lerp(snow, name === 'pine' ? .06 + rand() * .12 : .45); q.setFromAxisAngle(up, rand() * 6); M.compose(new T.Vector3(x, ground(x, y) - .4, -y), q, new T.Vector3(f, f * (.9 + rand() * .3), f)); im.setMatrixAt(i, M); im.setColorAt(i, col); });
    im.castShadow = im.receiveShadow = true; scene.add(im);
    if (look.snow && name === 'pine') { const cap = new T.InstancedMesh(pineCap, new T.MeshLambertMaterial({ flatShading: true, color: snow }), list.length); cap.instanceMatrix = im.instanceMatrix; cap.receiveShadow = true; scene.add(cap); }
  }

  // --- handmade places
  landmarks.add({ scene, look, ground, H, LM, rural, hits, C, V, Soup, solid, data });

  // --- light
  scene.add(new T.HemisphereLight(C(look.amb), C(look.ground2), look.ambI));
  const sun = new T.DirectionalLight(C(look.sun), look.sunI), span = Math.hypot(W, D) / 2 + 200, mh = hs / hn; sun.position.set(center[0] - 2460, mh + 3450, -center[1] + 2940); sun.target.position.set(center[0], mh, -center[1]); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(8192, 8192); Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 10, far: 12000 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .9; sun.shadow.radius = 2.2; sun.shadow.intensity = .62;

  // --- a map-like camera: no perspective, so the picture can slide and pins stay put
  const cw = (chunk.x1 - chunk.x0) / 2, ch = (chunk.v1 - chunk.v0) / 2, camera = new T.OrthographicCamera(-cw, cw, ch, -ch, 1, 20000), at = new T.Vector3(chunk.x0 + cw, 0, (chunk.v0 + ch) / sp);
  camera.position.copy(at).addScaledVector(new T.Vector3(0, sp, cp), 10000); camera.lookAt(at); camera.updateMatrixWorld();
  return { scene, camera, plane, dem, routes, look, trees: trees.length, B };
}
