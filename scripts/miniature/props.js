// Live things that stand on the picture: the buses and the stops. Modelled in metres, lit by the same
// sun and seen from the same angle as the map, then rendered into sprite sheets by props.ts.
import * as THREE from 'three';
import { LOOKS, PITCH } from './scene.js';

const C = (s, k = 1) => new THREE.Color(s).multiplyScalar(k);
const PAPER = '#fffaf0';
const PAINT = {
  day: { tint: '#ffffff', glass: '#27404a', glass2: '#4d7482', shade: .34, shadow: '#4a3a5c' },
  evening: { tint: '#b7a3c4', glass: '#ffca78', glass2: '#ffe0a6', shade: .5, shadow: '#120c26' },
  winter: { tint: '#f4effa', glass: '#ffd48c', glass2: '#ffe7ba', shade: .3, shadow: '#3c4a7c' },
  winternight: { tint: '#b3b2d8', glass: '#ffca78', glass2: '#ffe0a6', shade: .45, shadow: '#141a3c' },
};

/** The windows of a bus with its lights off, and what is seen through its open door. */
const ASLEEP = { glass: '#27404a', glass2: '#4d7482' }, INSIDE = '#ffe9b8';

/** Coloured faces, flat-shaded. `glow` faces ignore the light. */
class Model {
  solid = { p: [], c: [] }; glow = { p: [], c: [] }; at = v => v;
  /** Glowing faces cast no shadow: a tall sign's plate would leave a stray disc far from its foot. */
  quiet = false;
  tri(a, b, c, s, glow) { const t = glow ? this.glow : this.solid; for (const v of [a, b, c]) { t.p.push(...this.at(v)); t.c.push(s.r, s.g, s.b); } }
  quad(a, b, c, d, s, glow) { this.tri(a, b, c, s, glow); this.tri(a, c, d, s, glow); }
  /** x along, y up, z to the right-hand side. */
  box([x0, x1], [y0, y1], [z0, z1], s, { top = s, glow } = {}) {
    const f = (a, b, c, d, k = s) => this.quad(a, b, c, d, k, glow);
    f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    f([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
  }
  /** A slab with rounded corners in plan; `inset` draws the top in, like a moulded roof. */
  slab(L, W, r, y0, y1, s, { inset = 0, top = s, cx = 0, cz = 0, cap = true, glow } = {}) {
    const ring = (l, w, q) => { const o = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 4; i++) { const a = (a0 + i / 4) * Math.PI / 2; o.push([cx + sx * (l / 2 - q) + Math.cos(a) * q, cz + sz * (w / 2 - q) + Math.sin(a) * q]); } return o; };
    const a = ring(L, W, r), b = ring(L - inset * 2, W - inset * 2, Math.max(r - inset, .05)), n = a.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad([a[j][0], y0, a[j][1]], [a[i][0], y0, a[i][1]], [b[i][0], y1, b[i][1]], [b[j][0], y1, b[j][1]], s, glow); if (cap) this.tri([cx, y1, cz], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]], top, glow); }
  }
  /** A wheel standing across the bus. */
  wheel(x, z, r, w, s, hub) { const n = 14, side = Math.sign(z); for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (t, q, d) => [x + Math.cos(t) * q, r + Math.sin(t) * q, z + d * side]; this.quad(p(a, r, -w), p(b, r, -w), p(b, r, 0), p(a, r, 0), s); this.tri([x, r, z], ...(side > 0 ? [p(a, r, 0), p(b, r, 0)] : [p(b, r, 0), p(a, r, 0)]), s); this.tri([x, r, z + .03 * side], ...(side > 0 ? [p(a, r * .55, .03), p(b, r * .55, .03)] : [p(b, r * .55, .03), p(a, r * .55, .03)]), hub); } }
  post(x, z, r, y0, y1, s, n = 8) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (t, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r]; this.quad(p(b, y0), p(a, y0), p(a, y1), p(b, y1), s); this.tri([x, y1, z], p(b, y1), p(a, y1), s); } }
  /** An upright disc facing +z. */
  coin(x, y, z, r, d, face, rim, glow, n = 28) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (t, e) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z + e]; this.tri([x, y, z + d], p(a, d), p(b, d), face, glow); this.quad(p(a, 0), p(b, 0), p(b, d), p(a, d), rim, glow); } }
  /** A body given by its level outlines from the ground up: tail, nose and half width at each height, corners cut by `r`. */
  hull(rings, faces, top) {
    const ring = ({ y, tail, nose, hw, r = .3 }) => [[nose - r, hw], [tail + r * .6, hw], [tail, hw - r * .6], [tail, -hw + r * .6], [tail + r * .6, -hw], [nose - r, -hw], [nose, -hw + r * 1.6], [nose, hw - r * 1.6]].map(([x, z]) => [x, y, z]);
    const at = rings.map(ring), part = ['side', 'tail', 'tail', 'tail', 'side', 'bow', 'nose', 'bow'];
    for (let k = 0; k + 1 < at.length; k++) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, f = faces[k]; this.quad(at[k][j], at[k][i], at[k + 1][i], at[k + 1][j], f[part[i]] ?? f.all); }
    const last = at[at.length - 1], c = [(rings[rings.length - 1].tail + rings[rings.length - 1].nose) / 2, rings[rings.length - 1].y, 0]; for (let i = 0; i < 8; i++) this.tri(c, last[(i + 1) % 8], last[i], top);
  }
  mesh() {
    const g = new THREE.Group();
    for (const [k, M] of [['solid', THREE.MeshLambertMaterial], ['glow', THREE.MeshBasicMaterial]]) { const t = this[k]; if (!t.p.length) continue; const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3)); b.computeVertexNormals(); const m = new THREE.Mesh(b, new M({ vertexColors: true, side: THREE.DoubleSide })); m.castShadow = k === 'solid' || !this.quiet; m.receiveShadow = k === 'solid'; g.add(m); }
    return g;
  }
}

/**
 * Isuzu Novociti Life in Tbilisi green, a little plumper than life so it reads at thumb size. Drives towards +x.
 * `parked` it waits at its first stop: lights off, doors open.
 */
function bus(look, state) {
  const parked = state === 'parked', m = new Model(), P = parked ? { ...PAINT[look], ...ASLEEP } : PAINT[look], lit = look !== 'day' && !parked, snow = LOOKS[look].snow, t = C(P.tint).lerp(C('#ffffff'), .75), col = s => C(s).multiply(t);
  const green = col('#4fc05a'), deep = col('#38a24a'), roof = snow ? C('#f6f9fe') : col('#6fd473'), black = col('#1d2a30'), tyre = col('#2a2c33'), hub = col('#c9ccd2'), glass = C(P.glass), hi = C(P.glass2), amber = C('#ffb43c'), white = C('#fff7df');
  const L = 8.6, W = 3.1, hw = W / 2;
  m.slab(L, W - .12, .5, .42, .8, col('#27343a'), { cap: false });
  m.slab(L, W, .55, .6, 1.66, green, { cap: false });                         // skirt
  m.slab(L + .05, W + .05, .56, .95, 1.07, deep, { cap: false });             // a crease along it
  m.slab(L - .1, W - .1, .52, 1.66, 3.02, black, { cap: false });             // everything above is dark glass
  m.slab(L, W, .55, 3.02, 3.4, roof, { inset: .2 });
  m.slab(2.9, 1.7, .3, 3.4, 3.74, snow ? C('#ffffff') : col('#8be08a'), { inset: .14, cx: -1.5 }); // air conditioner
  if (!snow) m.slab(.9, .9, .12, 3.4, 3.48, deep, { cx: 2.1 });
  for (const s of [1, -1]) { // panes; the doors are on the right
    const z = s * (hw - .03), pane = (a, b, y0 = 1.78, y1 = 2.9, c = glass) => m.box([a, b], [y0, y1], s > 0 ? [z, z + .05] : [z - .05, z], c, { glow: lit });
    const spans = s > 0 ? [[-3.7, -2.5], [-.95, .2], [.35, 1.5]] : [[-3.7, -2.45], [-2.3, -1], [-.85, .45], [.6, 1.9], [2.05, 3.35]];
    for (const [a, b] of spans) { pane(a, b); if (!lit) m.quad([a + .25, 1.8, z + s * .06], [a + .6, 1.8, z + s * .06], [a + .95, 2.88, z + s * .06], [a + .6, 2.88, z + s * .06], hi); }
    if (s > 0) for (const [a, b] of [[-2.3, -1.12], [1.75, 2.95]]) { m.box([a, b], [.7, 2.92], [z, z + .07], black); const c = (a + b) / 2; if (parked) { doorway(m, [a, b], [.74, 2.86], z, black, hi); continue; } m.box([a + .1, c - .05], [.92, 2.8], [z + .02, z + .1], lit ? glass : hi, { glow: lit }); m.box([c + .05, b - .1], [.92, 2.8], [z + .02, z + .1], lit ? glass : hi, { glow: lit }); }
    m.quad([-L / 2 + .5, 1.6, z + s * .07], [-2.4, 1.6, z + s * .07], [-3.3, 2.15, z + s * .07], [-L / 2 + .5, 2.45, z + s * .07], green); // green climbs at the tail
    for (const x of [-2.75, 2.65 - (s > 0 ? -.95 : 0)]) { const zz = s * (hw + .02); m.wheel(x, zz, .58, .4, tyre, hub); }
    m.box([3.7, 3.95], [2.1, 2.75], s > 0 ? [hw + .12, hw + .34] : [-hw - .34, -hw - .12], black); // mirrors
  }
  { // the face: windscreen, number board, lights
    const x = L / 2 - .05; m.box([x, x + .07], [1.5, 2.6], [-hw + .34, hw - .34], lit ? C('#ffd890') : C('#6fa0ae'), { glow: lit }); if (!lit) m.quad([x + .08, 1.52, .5], [x + .08, 1.52, -.1], [x + .08, 2.58, -.65], [x + .08, 2.58, -.05], C('#b9dade'));
    m.box([x, x + .1], [2.62, 3.04], [-hw + .34, hw - .34], black); if (!parked) m.box([x + .1, x + .13], [2.7, 2.95], [-.95, .95], amber, { glow: true });
    m.box([x, x + .12], [1.18, 1.36], [-hw + .4, hw - .4], col('#2a7a3a')); for (const z of [-1, 1]) m.box([x + .02, x + .16], [.98, 1.3], z > 0 ? [.72, 1.2] : [-1.2, -.72], parked ? hub : white, { glow: !parked });
  }
  { const x = -L / 2 + .05; m.box([x - .06, x], [1.95, 2.85], [-hw + .4, hw - .4], lit ? C('#e8a860') : C('#3d5a66'), { glow: lit }); m.box([x - .08, x], [1.1, 1.75], [-.95, .95], black); for (const z of [-1, 1]) m.box([x - .1, x], [1, 1.5], z > 0 ? [1.02, 1.26] : [-1.26, -1.02], C(lit ? '#ff4a3a' : '#d8402f'), { glow: true }); m.box([x - .07, x], [.72, .88], [-1.1, 1.1], col('#f2b23a')); }
  return m;
}

/** An open door on the right: light inside, the leaves folded out at both edges. */
function doorway(m, [a, b], [y0, y1], z, frame, leaf) {
  m.box([a + .1, b - .1], [y0 + .1, y1 - .06], [z + .02, z + .1], C(INSIDE), { glow: true });
  for (const x of [a, b - .12]) m.box([x, x + .12], [y0, y1], [z + .02, z + .62], frame, { top: leaf });
}

/** The blue Ford Transit that runs the 400s and 500s, as plump as the bus beside it. Drives towards +x. `parked` as the bus. */
function minibus(look, state) {
  const parked = state === 'parked', m = new Model(), P = parked ? { ...PAINT[look], ...ASLEEP } : PAINT[look], lit = look !== 'day' && !parked, snow = LOOKS[look].snow, t = C(P.tint).lerp(C('#ffffff'), .75), col = s => C(s).multiply(t);
  const blue = col('#2f74b5'), bonnet = col('#4287c6'), roof = snow ? C('#f6f9fe') : col('#5a9bd4'), dark = col('#3c444d'), black = col('#1d2a30'), tyre = col('#2a2c33'), hub = col('#d3d7dc'), glass = C(P.glass), hi = C(P.glass2), white = C('#fff7df');
  const screen = lit ? C('#ffd890') : C('#6fa0ae'), hw = y => 1.36 - Math.max(0, y - 1.9) * .13;
  m.hull([
    { y: .42, tail: -3.5, nose: 3.3, hw: 1.28 }, { y: .98, tail: -3.56, nose: 3.56, hw: 1.38 }, { y: 1.58, tail: -3.56, nose: 3.46, hw: 1.36 }, { y: 1.9, tail: -3.54, nose: 2.5, hw: 1.36 },
    { y: 2.9, tail: -3.48, nose: 1.5, hw: hw(2.9), r: .26 }, { y: 3.28, tail: -3.4, nose: .75, hw: hw(3.28) - .12, r: .26 }, { y: 3.36, tail: -3.2, nose: .3, hw: .85 },
  ], [{ all: dark }, { all: blue }, { all: blue, nose: bonnet, bow: bonnet }, { all: blue, bow: black, nose: black }, { all: blue, nose: roof, bow: roof }, { all: roof }], roof);
  for (const s of [1, -1]) { // the sliding door is on the right
    const p = (x, y, d = .03) => [x, y, s * (hw(y) + d)], pane = (a, b, c = b, y0 = 2.02, y1 = 2.78) => { m.quad(p(a - .05, y0 - .06, .015), p(b + .06, y0 - .06, .015), p(c + .04, y1 + .06, .015), p(a - .05, y1 + .06, .015), black); m.quad(p(a, y0), p(b, y0), p(c, y1), p(a, y1), glass, lit); if (!lit) m.quad(p(a + .2, y0 + .02, .04), p(a + .5, y0 + .02, .04), p(a + .8, y1 - .02, .04), p(a + .5, y1 - .02, .04), hi); };
    pane(-3.25, -2); pane(-1.88, -.62); pane(-.5, .72); pane(.95, 2.05, 1.42);
    for (const [a, b, y] of [[-3.3, -.5, 1.72], [.85, .9, 1.5]]) if (s > 0 || a > 0) m.box([a, b], a > 0 ? [1.02, 2.7] : [y, y + .06], s > 0 ? [hw(1) - .02, hw(1) + .03] : [-hw(1) - .03, -hw(1) + .02], C(blue, .72));
    if (parked && s > 0) doorway(m, [-.56, .78], [.78, 2.8], hw(1), black, hi);
    for (const x of [-2.15, 2.3]) { const z = s * 1.4; m.wheel(x, z, .54, .36, tyre, hub); m.box([x - .66, x + .66], [1.04, 1.14], s > 0 ? [1.3, 1.44] : [-1.44, -1.3], dark); }
    m.box([1.98, 2.2], [1.95, 2.5], s > 0 ? [1.48, 1.72] : [-1.72, -1.48], black); // mirrors
  }
  { // the sloping windscreen, grille and lights
    const q = (y, z, d = .03) => [2.5 - (y - 1.9) + d, y + d, z]; m.quad(q(1.97, 1.02), q(1.97, -1.02), q(2.82, -.92), q(2.82, .92), screen, lit); if (!lit) m.quad(q(1.99, .5, .05), q(1.99, 0, .05), q(2.8, -.5, .05), q(2.8, .02, .05), C('#b9dade'));
    m.box([3.5, 3.6], [1.02, 1.46], [-.72, .72], black); m.box([3.6, 3.63], [1.2, 1.26], [-.66, .66], C('#aab4bb')); m.box([3.58, 3.64], [.62, .8], [-.42, .42], C('#eef1f2'));
    for (const z of [-1, 1]) m.box([3.36, 3.58], [1.2, 1.5], z > 0 ? [.8, 1.18] : [-1.18, -.8], parked ? hub : white, { glow: !parked });
  }
  { const x = -3.53; m.box([x - .05, x], [2, 2.75], [-.98, .98], lit ? C('#e8a860') : C('#3d5a66'), { glow: lit }); for (const z of [-1, 1]) m.box([x - .09, x], [1.15, 1.85], z > 0 ? [1.08, 1.28] : [-1.28, -1.08], C(lit ? '#ff4a3a' : '#d8402f'), { glow: true }); m.box([x - .07, x], [.98, 1.16], [-.4, .4], C('#eef1f2')); }
  return m;
}

/**
 * The stop sign: a round plate with a bus, a metro M or a cable car on a post, leaning back to face the viewer. `pad` colours the paved spot
 * of the stop in hand; its post is tall enough for a bus to pull up under the plate.
 */
function sign(look, mode, plate, ink, k, pad) {
  const m = new Model(), glow = look !== 'day' || !!pad, pole = C('#34474f').multiply(C(PAINT[look].tint)), y = pad ? 12.4 : 4.7 * k, r = 1.75 * k, f = C(plate), g = C(ink), rim = ink === PAPER ? C(PAPER) : g, d = .34 * k;
  if (pad) { m.quiet = true; m.post(0, 0, 2.4, 0, .1, C(pad), 36); m.post(0, 0, 1.9, .1, .2, C(PAPER).multiply(C(PAINT[look].tint)), 36); }
  m.post(0, 0, .36 * k, 0, .42 * k, pole, 14); m.post(0, 0, .15 * k, 0, y - r * .9, pole, 10);
  const lean = PITCH * .9, co = Math.cos(lean), si = Math.sin(lean); m.at = ([a, b, c]) => [a, y + (b - y) * co + c * si, -(b - y) * si + c * co];
  // Unlit at night, so the plates stay readable in the dusk.
  m.coin(0, y, -d / 2, r * 1.14, d * .8, rim, C(rim, .72), glow, 40); m.coin(0, y, -d / 2 + d * .8, r * .97, d * .25, f, f, glow, 40);
  const z = [d * .55, d * .75], z2 = [d * .75, d * .82], b = (x0, x1, y0, y1, c = g, zz = z) => m.box([x0 * r, x1 * r], [y + y0 * r, y + y1 * r], zz, c, { glow });
  const shape = (...points) => m.quad(...points.map(([px, py]) => [px * r, y + py * r, d * .75]), g, glow);
  if (mode === 'metro') { b(-.58, -.34, -.46, .48); b(.34, .58, -.46, .48); shape([-.13, -.3], [.13, -.3], [-.3, .48], [-.58, .48]); shape([-.13, -.3], [.13, -.3], [.58, .48], [.3, .48]); return m; }
  if (mode === 'cable') { shape([-.8, .36], [.8, .6], [.8, .7], [-.8, .46]); b(-.05, .05, .14, .56); b(-.5, .5, -.28, .2); shape([-.36, -.5], [.36, -.5], [.5, -.28], [-.5, -.28]); b(-.4, -.16, -.2, .1, f, z2); b(-.1, .1, -.2, .1, f, z2); b(.16, .4, -.2, .1, f, z2); return m; }
  b(-.5, .5, -.4, .56); b(-.58, -.5, 0, .34); b(.5, .58, 0, .34); b(-.42, -.2, -.56, -.4); b(.2, .42, -.56, -.4); b(-.38, .38, -.02, .34, f, z2); b(-.22, .22, .42, .49, f, z2); b(-.39, -.22, -.28, -.13, f, z2); b(.22, .39, -.28, -.13, f, z2);
  return m;
}

const VERMILION = { day: '#ee4f2e', evening: '#ff6a45', winter: '#e8452f', winternight: '#ff6a45' }, PINE = { day: '#0d6a5b', evening: '#1f8a7e', winter: '#0d6a5b', winternight: '#1f8a7e' };
const MAKE = {
  bus, minibus,
  here: (l, mode) => sign(l, mode, VERMILION[l], PAPER, 1.75, VERMILION[l]), look: (l, mode) => sign(l, mode, PAPER, VERMILION[l], 1.75, VERMILION[l]),
  saved: (l, mode) => sign(l, mode, PINE[l], PAPER, .95), stop: (l, mode) => sign(l, mode, PAPER, PINE[l], .74),
};

const glowTexture = (() => { let t; return () => { if (t) return t; const c = new OffscreenCanvas(64, 64), g = c.getContext('2d'), d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.45, 'rgba(255,255,255,.38)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); return t = new THREE.CanvasTexture(c); }; })();
const beamTexture = (() => { let t; return () => { if (t) return t; const c = new OffscreenCanvas(64, 64), g = c.getContext('2d'); const im = g.createImageData(64, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = x / 63, v = Math.abs(y - 31.5) / 31.5, w = .35 + .65 * u, a = Math.max(0, 1 - (v / w) ** 2) * (1 - u) ** 1.3; im.data.set([255, 255, 255, a * 255], (y * 64 + x) * 4); } g.putImageData(im, 0, 0); return t = new THREE.CanvasTexture(c); }; })();

/** One frame. A sign says what stops there after a dash: `here-metro`, a bus that it is `parked`. `bare` leaves out what lies on the ground. `turn` is the heading in radians, counter-clockwise from east. The ground point sits `anchor` down the frame. */
export function propScene(kind, look, turn, { w, h, anchor, bare = false }) {
  const L = LOOKS[look], P = PAINT[look], scene = new THREE.Scene(), body = new THREE.Group(); body.add(MAKE[kind.split('-')[0]](look, kind.split('-')[1]).mesh()); body.rotation.y = turn; scene.add(body);
  scene.add(new THREE.HemisphereLight(C(L.amb), C(L.ground2), L.ambI));
  const sun = new THREE.DirectionalLight(C(L.sun), L.sunI); sun.position.set(-24.6, 34.5, 29.4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 120 }); sun.shadow.bias = -.002; sun.shadow.normalBias = .03; scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: C(P.shadow), opacity: P.shade })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; if (!bare) scene.add(floor);
  const flat = (sx, sz, map, color, opacity, x = 0, z = 0, parent = scene) => { const g = new THREE.PlaneGeometry(sx, sz); g.rotateX(-Math.PI / 2); const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: C(color), transparent: true, opacity, depthWrite: false })); q.position.set(x, .05, z); parent.add(q); };
  // Where the headlights of what drives are, in metres from its middle.
  const lights = bare ? 0 : { bus: 4.2, minibus: 3.4 }[kind];
  if (lights) flat(lights * 2.6, 5.4, glowTexture(), P.shadow, .45);
  if (lights && look !== 'day') flat(6.2, 5, beamTexture(), '#ffe3a0', look === 'winter' ? .5 : .75, lights + 3.1, 0, body);
  const s = Math.sin(PITCH), c = Math.cos(PITCH), camera = new THREE.OrthographicCamera(-w / 2, w / 2, h * anchor, -h * (1 - anchor), 1, 400); camera.position.set(0, s * 100, c * 100); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  return { scene, camera };
}
