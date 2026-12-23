import * as THREE from 'three';
const KX = 83140, KY = 111130, P = (lat, lon) => [(lon - 44.802) * KX, (lat - 41.6938) * KY];

// Places drawn by hand. Positions are the real ones; sizes are exaggerated to read on a phone.
const AT = {
  tower: [-1417, 224], wheel: [-1737, 201], liberty: P(41.69339, 44.8015), peace: [503, -91], market: P(41.69708, 44.80307), metro: [-154, 129], mother: P(41.68812, 44.8046), narikala: P(41.68773, 44.80869), clock: [-39, -109], sameba: [1207, 417], justice: [380, 583],
  tree: [-257, 357], fountain: P(41.66339, 44.70665), gate: [-6563, -3866], lost: P(41.68741, 44.73869), kvtime: [-1091, 226], udzo: P(41.67378, 44.70011), azeula: [-9139, -5938], bioli: P(41.66674, 44.7189), memorial: P(41.65543, 44.72563), farm: P(41.64314, 44.64369), manor: P(41.66327, 44.70418), shop: P(41.6637, 44.7077), chronicle: [577, 8515],
};
const CHURCH = { 585352693: 2.4, 1064270003: 1.5, 77895547: 1.35, 65299828: 1.35, 163799009: .8, 1321494840: 2.9, 79394532: 0 };
const skip = [440933580, 1066392731, 539852617, 1175460030, 1315650616, 374400161, 1132240803, 1132249823, 1522933362, 1132240783, 25699467, 1587070672, 539852613, 1305761984, 1018836829, 1207561125, 437940450, 79394532, 1487263640, 79398754, 1321494753, 1062718406];

// Down the middle of Rustaveli Avenue, from Liberty Square to the Republic, a line of lights every 55 m: [x, y, turn].
const GARLANDS = (() => {
  const way = [[-96, 68], [-150, 185], [-215, 325], [-260, 412], [-320, 528], [-345, 572], [-465, 705], [-545, 795], [-625, 885], [-690, 955]], out = []; let left = 20;
  for (let i = 1; i < way.length; i++) { const [a, b] = way[i - 1], [c, d] = way[i], L = Math.hypot(c - a, d - b); for (; left < L; left += 55) out.push([a + (c - a) * left / L, b + (d - b) * left / L, Math.atan2(d - b, c - a) + Math.PI / 2]); left -= L; }
  return out;
})();

const around = ([x, y]) => list => list.map(([a, b]) => [x + a, y + b]);
const UDZO = { // the stone wall, from the back terrace down the cliff side, round the tip and up to the gate
  wall: [[-60, 94], [-50, 78], [-42, 62], [-32, 44], [-24, 30], [-18, 18], [-17, 2], [-19, -16], [-23, -38], [-23, -49], [-18, -55], [-10, -54], [-5, -46], [3, -34], [12, -22], [20, -10], [27, 4], [28, 20], [24, 36], [17, 49], [9, 58]],
  back: [[4, 100], [-18, 166], [-62, 160]],
  paths: [[[-6, -9], [-7, -20], [-11, -34], [-15, -46]], [[2, 8], [4, 24], [-4, 44], [-10, 62]], [[9, 58], [2, 78], [-14, 112], [-26, 128]]],
};
const udzo = around(AT.udzo);

export const landmarks = {
  AT, skip,
  /** Walled gardens: lawn and paths go on the ground, and the woods keep out. */
  yards: [{ ring: udzo([...UDZO.wall, ...UDZO.back]), lawn: udzo(UDZO.wall), paths: UDZO.paths.map(udzo) }],
  clear: [...udzo([[-62, 42], [-52, 2], [-44, -40], [2, -66], [34, -40]]).map((q, i) => [...q, [34, 32, 26, 30, 20][i]]), [...AT.justice, 58], [...AT.fountain, 44], [...AT.gate, 17], [...AT.azeula, 44], [AT.azeula[0] - 78, AT.azeula[1], 36], [AT.azeula[0] + 78, AT.azeula[1], 36], [...AT.liberty, 38], [...AT.mother, 14], [...AT.memorial, 16], [...AT.chronicle, 42], [...AT.wheel, 30], [...AT.lost, 10], [-1476, 0, 14], [-1523, 17, 14], [-1585, 196, 14], [-1504, 101, 12], [...AT.market, 34], [...AT.tree, 13], [...AT.tower, 50], [AT.tower[0] - 72, AT.tower[1], 46]],
  /** Bridges drawn by hand: a mapped bridge within the radius gets no deck of its own, [x, y, radius]. */
  spans: [[...AT.peace, 130]],
  /** Paved squares: the ground is levelled under them, [x, y, radius]. */
  flats: [[...AT.fountain, 62], [...AT.chronicle, 53], [...AT.liberty, 53], [...AT.market, 37]],
  style(o, c) { if (Math.hypot(c[0] + 6909, c[1] + 3007) < 330 && Math.hypot(c[0] + 6970, c[1] + 2865) > 70) return { wall: '#b98a60', roof: 'grass' }; if (o.t.building === 'greenhouse') return { wall: '#d4ece4', roof: '#bfe0d8', pitch: true }; if (Math.hypot(c[0] + 13162, c[1] + 5630) < 270) return { wall: '#f7ead0', roof: '#98a3a5', pitch: true }; },
  owns: o => o.t.amenity === 'place_of_worship' && o.t.religion !== 'muslim' && o.t.religion !== 'jewish',
  add({ scene, look, ground, hits, C, Soup, solid, data, LM, rural }) {
    const night = look.winLit > 0, snow = !!look.snow, soup = new Soup(), low = new Soup(), glowSoup = new Soup(), { tint, party } = look, white = look.snow;
    const big = LM;
    const col = (s, raw) => raw ? C(s) : C(s).multiply(C(tint)), cap = s => snow ? C(white) : col(s);
    /** Local frame: x right, y up, z towards the viewer. */
    const kit = ([x, y], k = 1, rot = 0, h0) => {
      k *= LM; const g0 = h0 ?? ground(x, y), co = Math.cos(rot), si = Math.sin(rot), W = ([a, b, c]) => [x + (a * co + c * si) * k, g0 + b * k, -y + (-a * si + c * co) * k];
      const S = c => c.glow ? glowSoup : c.low ? low : soup, q = (a, b, c, d, s) => S(s).quad(W(a), W(b), W(c), W(d), s), t = (a, b, c, s) => S(s).tri(W(a), W(b), W(c), s);
      const o = {
        W, q, t,
        box(cx, y0, cz, w, h, d, s, top = s) { const a = cx - w / 2, b = cx + w / 2, e = cz - d / 2, f = cz + d / 2, y1 = y0 + h; q([a, y0, f], [b, y0, f], [b, y1, f], [a, y1, f], s); q([b, y0, f], [b, y0, e], [b, y1, e], [b, y1, f], s); q([b, y0, e], [a, y0, e], [a, y1, e], [b, y1, e], s); q([a, y0, e], [a, y0, f], [a, y1, f], [a, y1, e], s); q([a, y1, f], [b, y1, f], [b, y1, e], [a, y1, e], top); },
        gable(cx, y0, cz, w, h, d, s, over = .8, wall = s) { const a = cx - w / 2 - over, b = cx + w / 2 + over, e = cz - d / 2 - over, f = cz + d / 2 + over, y1 = y0 + h; q([a, y0, f], [b, y0, f], [b, y1, cz], [a, y1, cz], s); q([b, y0, e], [a, y0, e], [a, y1, cz], [b, y1, cz], s); t([b, y0, f], [b, y0, e], [b, y1, cz], wall); t([a, y0, e], [a, y0, f], [a, y1, cz], wall); },
        gableZ(cx, y0, cz, w, h, d, s, over = .8, wall = s) { const a = cx - w / 2 - over, b = cx + w / 2 + over, e = cz - d / 2 - over, f = cz + d / 2 + over, y1 = y0 + h; q([a, y0, e], [a, y0, f], [cx, y1, f], [cx, y1, e], s); q([b, y0, f], [b, y0, e], [cx, y1, e], [cx, y1, f], s); t([a, y0, f], [b, y0, f], [cx, y1, f], wall); t([b, y0, e], [a, y0, e], [cx, y1, e], wall); },
        cyl(cx, y0, cz, r0, r1, h, s, n = 12, top = s) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (r, t, y) => [cx + Math.cos(t) * r, y, cz - Math.sin(t) * r]; if (r1 > .01) { q(p(r0, a, y0), p(r0, b, y0), p(r1, b, y0 + h), p(r1, a, y0 + h), s); t(p(r1, a, y0 + h), p(r1, b, y0 + h), [cx, y0 + h, cz], top); } else t(p(r0, a, y0), p(r0, b, y0), [cx, y0 + h, cz], s); } },
        dome(cx, y0, cz, r, s, n = 12, sq = 1) { for (let j = 0; j < 4; j++) { const u = j / 4 * Math.PI / 2, v = (j + 1) / 4 * Math.PI / 2; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (e, t) => [cx + Math.cos(t) * r * Math.cos(e), y0 + r * sq * Math.sin(e), cz - Math.sin(t) * r * Math.cos(e)]; q(p(u, a), p(u, b), p(v, b), p(v, a), s); } } },
        bar(a, b, w, s) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 1, 0); if (Math.abs(d.y) > .95) u.set(1, 0, 0); const r = u.clone().cross(d).normalize().multiplyScalar(w / 2), v = d.clone().cross(r).normalize().multiplyScalar(w / 2), p = (e, i, j) => [e[0] + r.x * i + v.x * j, e[1] + r.y * i + v.y * j, e[2] + r.z * i + v.z * j]; for (const [i, j, k2, l] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) q(p(a, i, j), p(b, i, j), p(b, k2, l), p(a, k2, l), s); },
        disc(cx, y0, cz, r, s, n = 28, sq = 1) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; t([cx + Math.cos(a) * r, y0, cz - Math.sin(a) * r * sq], [cx + Math.cos(b) * r, y0, cz - Math.sin(b) * r * sq], [cx, y0, cz], s); } },
        ring(y0, r0, r1, s, n = 28) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, p = (r, t) => [Math.cos(t) * r, y0, -Math.sin(t) * r]; q(p(r0, a), p(r1, a), p(r1, b), p(r0, b), s); } },
      };
      return o;
    };
    const lit = s => { const c = C(s); c.glow = true; return c; }, near = p => hits([p, p]);
    const low2 = (o, a, b, w, c) => { const k = c.clone(); o.bar(a, b, w, k); };
    const halos = []; const halo = (p, h, r, c, a = .8) => night && halos.push([p, h, r, c, a]);
    const pad = (p, r, s = look.paved) => { const R = r * LM, g = Math.max(...Array.from({ length: 8 }, (_, i) => ground(p[0] + Math.cos(i) * R * .8, p[1] + Math.sin(i) * R * .8)), ground(...p)); const o = kit(p, 1, 0, g + .3); const pc = C(s); pc.low = true; o.cyl(0, -14, 0, r * 1.02, r, 14, pc, 36); return g + .4; };

    // A cut-out: a flat shape with some thickness, standing in the plane that faces the viewer. The picture never turns, so a clean outline reads better than a small solid.
    const cut = (f, pts, z0, z1, c, L = q => q, side = c.clone().multiplyScalar(.82)) => { if (c.glow) side = c; for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(pts.map(q => new THREE.Vector2(...q)), [])) { f.t(L([...pts[a], z1]), L([...pts[b], z1]), L([...pts[d], z1]), c); f.t(L([...pts[a], z0]), L([...pts[b], z0]), L([...pts[d], z0]), side); } pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; f.q(L([...a, z0]), L([...b, z0]), L([...b, z1]), L([...a, z1]), side); }); };
    const limb = (f, pts, w, z0, z1, c, L) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l * w / 2, uy = (b[1] - a[1]) / l * w / 2; cut(f, [[a[0] - ux + uy, a[1] - uy - ux], [b[0] + ux + uy, b[1] + uy - ux], [b[0] + ux - uy, b[1] + uy + ux], [a[0] - ux - uy, a[1] - uy + ux]], z0, z1, c, L); } };
    const round = (x, y, r, n = 10) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.283) * r, y + Math.sin(i / n * 6.283) * r]);

    // Georgian churches: cross plan, drum and a pointed dome. Their roofs are grey-green, the one colour no house around them has. The cathedral has a golden dome and stands floodlit at night.
    const church = (p, k, rot = 0, gold, h0) => {
      const o = kit(p, k, rot, h0), st = col(gold ? '#f6dfae' : '#fff6e2', gold && night), rf = cap(gold ? '#c2a983' : '#7f9f92'), dm = !gold ? rf : night ? lit('#ffd27a') : col('#e2ac3f'), w = night ? lit('#ffcf7a') : col('#8c6a58');
      o.box(0, -6, 0, 20, 17, 11, st); o.gable(0, 11, 0, 20, 5, 11, rf); o.box(0, -6, 0, 10, 18.5, 17, st); o.gableZ(0, 12.5, 0, 10, 5, 17, rf, .8, st);
      o.cyl(0, 14, 0, 4.6, 4.6, 10, st, 10); o.cyl(0, 23.6, 0, 5.4, 0, 11.5, dm, 10); o.bar([0, 34, 0], [0, 39.5, 0], .9, col('#f2c14e')); o.bar([-1.6, 37.6, 0], [1.6, 37.6, 0], .9, col('#f2c14e'));
      for (const a of [-.95, -.1, .75]) { const x = Math.sin(a) * 4.75, z = Math.cos(a) * 4.75; o.box(x, 16.5, z, 1.3, 5, .6, w); } o.box(0, 2, 8.7, 2.6, 6, .5, w); o.box(-7, 3, 5.7, 1.4, 4, .4, w); o.box(7, 3, 5.7, 1.4, 4, .4, w);
      if (gold) for (const [x, z] of [[-9, 6], [9, 6], [-9, -6], [9, -6]]) { o.cyl(x, 8, z, 2, 2, 6, st, 8); o.cyl(x, 14, z, 2.5, 0, 5, dm, 8); }
      halo(p, 14 * k, 34 * k, '#ffc774', gold ? .7 : .5);
    };
    for (const b of data.build) if (landmarks.owns(b) && !skip.includes(b.id)) { const r = b.r[0], cx = r.slice(1).reduce((s, q) => s + q[0], 0) / (r.length - 1), cy = r.slice(1).reduce((s, q) => s + q[1], 0) / (r.length - 1); if (!near([cx, cy])) continue; let A = 0; for (let i = 0; i < r.length - 1; i++) A += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; church([cx, cy], CHURCH[b.id] ?? Math.max(.62, Math.min(1.25, Math.sqrt(Math.abs(A) / 2) / 20)) * (1 + .6 * rural(cx, cy)), 0, b.id === 585352693); }

    if (near(AT.tower)) { // Mtatsminda TV tower: an upright lattice shaft, two long legs leaning against it from the west, one pod where they meet and a thin mast above
      const o = kit(AT.tower, 1.12), red = col('#e0523a'), wh = col('#fff3df'), dk = col('#a03c30'), led = lit('#fff6d8');
      /** A red and white pole from a to b; at night a lamp sits on every piece of it. */
      const band = (a, b, n, w) => { const e = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; for (let i = 0; i < n; i++) { o.bar(e(i / n), e((i + 1) / n), w, i % 2 ? wh : red); if (night) o.dome(...e((i + .5) / n), w * .55, led, 5); } };
      const post = (i, y) => [[1, 1], [1, -1], [-1, -1], [-1, 1]][i % 4].map(v => v * (7.5 - 4 * y / 150));
      for (let i = 0; i < 4; i++) band([post(i, 0)[0], -6, post(i, 0)[1]], [post(i, 150)[0], 150, post(i, 150)[1]], 10, 2.2);
      for (let j = 0; j < 10; j++) for (let i = 0; i < 4; i++) { const a = post(i, j * 15), b = post(i + 1, j * 15 + 15); o.bar([a[0], j * 15, a[1]], [b[0], j * 15 + 15, b[1]], 1, j % 2 ? red : wh); }
      for (const z of [-26, 26]) { band([-64, -8, z], [-5, 100, z * .12], 9, 4.2); o.bar([-34.5, 46, z * .56], [-5, 60, 0], 1.6, wh); } o.bar([-34.5, 46, -14.6], [-34.5, 46, 14.6], 1.6, wh);
      o.cyl(0, 98, 0, 8.5, 11.5, 4, dk, 12); o.cyl(0, 102, 0, 11.5, 11.5, 9, night ? lit('#ffd98a') : col('#cfe6e4'), 12, wh); o.cyl(0, 111, 0, 12.2, 8, 3, red, 12); o.cyl(0, 148, 0, 5.2, 6.6, 2.6, wh, 10); o.cyl(0, 150.6, 0, 6.6, 6.6, 1.4, red, 10);
      for (let i = 0; i < 9; i++) o.cyl(0, 152 + i * 13.4, 0, 3 - i * .26, 2.74 - i * .26, 13.4, i % 2 ? wh : red, 6);
      halo(AT.tower, 275 * 1.12, 12, '#ff5a44', .9); halo(AT.tower, 105 * 1.12, 40, '#ffd9a0', .4);
    }
    if (near(AT.wheel)) { // Mtatsminda Park: the wheel stands on the very edge of the hill
      const o = kit(AT.wheel, 1.2), w = col('#fffaf0'), rd = col('#ef6a4c'), cs = ['#ef6a4c', '#f4b942', '#4fa7a0', '#f08a5d'].map(c => col(c)), R = 36, n = 24, rim = night ? lit('#ffe9b0') : w;
      const p = (t, r = R, z = 0) => [Math.cos(t) * r, 46 + Math.sin(t) * r, z]; for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 1) / n * 6.283; for (const z of [-2.4, 2.4]) { o.bar(p(a, R, z), p(b, R, z), 1.5, rim); o.bar(p(a, R, z), [0, 46, z], .6, w); } o.bar(p(a, R * .55, 0), p(b, R * .55, 0), .8, w); const g = p(a); o.box(g[0], g[1] - 6.4, 0, 4.6, 4.4, 4.6, cs[i % 4]); o.box(g[0], g[1] - 2, 0, 5.2, 1, 5.2, w); }
      o.cyl(0, 43, 0, 3, 3, 6, rd, 10); for (const z of [-5, 5]) for (const x of [-1, 1]) o.bar([x * 19, -4, z * 2], [0, 46, z], 2.6, rd); o.box(0, -5, 0, 34, 6, 15, col('#f3dcb2')); halo(AT.wheel, 46, 62, '#ffc27a', .5);
    }
    const carousel = (p, k, a, b) => { if (!near(p)) return; const o = kit(p, k), ca = col(a), cb = col(b), w = col('#fffaf0'); o.cyl(0, -3, 0, 9, 9, 4, w, 18); o.cyl(0, 1, 0, 1.6, 1.6, 9, col('#f2c14e'), 8); for (let i = 0; i < 16; i++) { const q = (t, r, y) => [Math.cos(t / 16 * 6.283) * r, y, -Math.sin(t / 16 * 6.283) * r], c = i % 2 ? ca : cb; o.q(q(i, 10, 8.4), q(i + 1, 10, 8.4), q(i + 1, 10, 10.4), q(i, 10, 10.4), c); o.t(q(i, 10, 10.4), q(i + 1, 10, 10.4), [0, 16, 0], snow ? C(white) : c); if (i % 2) { o.bar(q(i, 7.6, 1), q(i, 7.6, 10), .4, w); o.box(...q(i, 7.6, 3), 2.4, 2, 1.4, ca); } } o.dome(0, 15.6, 0, 1.3, col('#f2c14e'), 6); halo(p, 8, 26, '#ffd08a', .5); };
    carousel([-1476, 0], 1.15, '#ef6a4c', '#fff4dc'); carousel([-1523, 17], 1, '#4fa7a0', '#fff4dc');
    if (near([-1585, 196])) { const o = kit([-1585, 196], 1.1), pu = col('#8a6fc0'), yl = col('#f4b942'); o.cyl(0, -3, 0, 9, 9, 4, col('#f3dcb2'), 16); o.cyl(0, 1, 0, 2.2, 1.6, 7, pu, 10); o.dome(0, 8, 0, 3, pu, 10, 1.1); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, x = Math.cos(a), z = Math.sin(a), y = 4 + (i % 3) * 3; o.bar([0, 8, 0], [x * 6, y + 4, z * 6], .9, pu); o.bar([x * 6, y + 4, z * 6], [x * 10.4, y, z * 10.4], .9, pu); o.box(x * 10.4, y - 1.6, z * 10.4, 2.8, 2, 2.8, yl); } }
    if (near([-1504, 101])) { // the Wishing Tree
      const p = [-1504, 101], o = kit(p, 1.1), tr = col('#a9792f'), lf = ['#e0b54a', '#c9982f', '#efc968'].map(c => snow ? C(white) : col(c)); o.cyl(0, -3, 0, 8.6, 8.6, 4.4, col('#fff0d6'), 20, night ? lit('#8fe3f2') : col('#62c3cf')); o.cyl(0, 1, 0, 1.8, 1, 9, tr, 7); for (let i = 0; i < 7; i++) { const a = i * .9, e = [Math.cos(a) * 6, 13 + (i % 3) * 2.4, Math.sin(a) * 5]; o.bar([0, 8, 0], e, .8, tr); o.dome(e[0], e[1] - 1, e[2], 2.8, lf[i % 3], 7); } o.dome(0, 15, 0, 3.6, lf[0], 8); halo(p, 12, 26, '#bff2ff', .4);
    }
    if (near([-1284, 121])) { // Funicular Complex: white arcades at the top of the line
      const p = [-1284, 121], o = kit(p, 1.05, 1.1), st = col('#fff6e2'), dk = night ? lit('#ffcf7a') : col('#8c6a58'); o.box(0, -12, 0, 44, 25, 15, st); o.box(0, 13, 0, 46, 1.4, 17, cap('#e8d2a8')); for (let i = 0; i < 9; i++) for (const y of [-1, 6]) o.box(-19 + i * 4.75, y, 7.6, 2.7, 4.6, .4, dk); o.box(0, 14, 0, 15, 11, 12, st); o.box(0, 25, 0, 17, 1.4, 14, cap('#d9663f')); for (let i = 0; i < 3; i++) o.box(-4.4 + i * 4.4, 16, 6.1, 2.6, 6, .4, dk); halo(p, 12, 60, '#ffc774', .5);
    }
    if (near([-1357, 91])) { const p = [-1357, 91], o = kit(p, 1), w = col('#fffaf0'); o.cyl(0, -6, 0, 11, 11, 13, w, 20); o.cyl(0, 7, 0, 12.4, 12.4, 1.4, col('#f2c14e'), 20); o.dome(0, 8.4, 0, 10.6, snow ? C(white) : night ? lit('#ffe3b0') : col('#cfe6e4'), 16, .8); for (let i = 0; i < 10; i++) { const a = -i / 9 * 3.14; o.box(Math.cos(a) * 11.2, -2, -Math.sin(a) * 11.2, 1.6, 7, 1.6, night ? lit('#ffd98a') : col('#8c9ea0')); } }
    for (const l of data.line.filter(o => o.t.railway === 'funicular' && hits(o.r[0]))) { // the funicular: a raised track and its two red cars
      const r = l.r[0], rail = C(look.main), w = snow ? C('#b9bfd0') : C(look.rail).lerp(C(look.paved), .25); LM = 1; const z = kit([0, 0], 1, 0, 0), q = (p, h) => [p[0], ground(...p) + h, -p[1]]; for (let i = 0; i < r.length - 1; i++) { const a = r[i], b = r[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12)); for (let j = 0; j < n; j++) { const e = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u = e(j / n), v = e((j + 1) / n); low2(z, q(u, 3), q(v, 3), 5.6, w); low2(z, q(u, 5), q(v, 5), 1.5, rail); z.bar(q(u, -8), q(u, 3), 2.6, w); } } LM = big;
    }
    for (const p of [[-939, 158], [-1179, 134]]) if (near(p)) { const o = kit(p, 1.1, .05), c = col('#e0432f'), wi = night ? lit('#ffe2a6') : col('#cfe6e4'); for (let i = 0; i < 3; i++) { const x = 6.6 - i * 6.6, y = 3 - i * 3.2 + 3; o.box(x, y, 0, 6.8, 7, 6, c); o.box(x, y + 3, 3.1, 5, 2.6, .3, wi); o.box(x, y + 7, 0, 7, .8, 6.6, col('#fff4dc')); } }
    { const seen = []; for (const v of data.node) if (v.t.tourism === 'viewpoint' && near(v.p) && !landmarks.clear.some(c => Math.hypot(v.p[0] - c[0], v.p[1] - c[1]) < 70)) { // viewpoints: a small deck with a flag
      if (seen.some(q => Math.hypot(q[0] - v.p[0], q[1] - v.p[1]) < 90)) continue; seen.push(v.p); const o = kit(v.p, .95, .3), wd = col('#c08a5a'), dk = col('#8a5d3f'); o.box(0, -6, 0, 12, 8, 9, dk, snow ? C(white) : wd); for (const [x, z] of [[-5.6, -4], [0, -4], [5.6, -4], [-5.6, 4], [5.6, 4]]) o.box(x, 2, z, .8, 3.6, .8, dk); o.bar([-5.6, 5.4, -4], [5.6, 5.4, -4], .7, wd); for (const x of [-5.6, 5.6]) o.bar([x, 5.4, -4], [x, 5.4, 4], .7, wd); o.bar([4, 2, -3], [4, 17, -3], .8, col('#fff4dc')); o.q([4, 17, -3], [12, 15.6, -2.4], [12, 11.4, -2.4], [4, 12.2, -3], col('#ef5a3c')); } }
    if (near(AT.liberty)) { // Liberty Square: a round garden, the grey column with its golden capital, and St George killing the dragon in gold
      const p = AT.liberty, g = pad(p, 34, look.paved), o = kit(p, 1, 0, g), st = col('#d6d1ca'), st2 = col('#c2bcb4'), gold = ['#f6bd35', '#d9992a', '#ffd45c'].map(c => night ? lit(c) : col(c));
      o.ring(.5, 12, 27, C(look.park)); o.ring(.9, 27, 29.5, col('#fff0d6')); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; o.dome(Math.cos(a) * 21, .4, Math.sin(a) * 21, 2.4, col(['#e8604c', '#f6c04d', '#f4909a'][i % 3]), 6); }
      o.cyl(0, 0, 0, 9.5, 8.6, 4, st2, 16, st); o.cyl(0, 4, 0, 6, 5.4, 6, st, 12); o.cyl(0, 10, 0, 3.7, 3.2, 40, st, 12); o.cyl(0, 52.4, 0, 3.4, 3.4, 3.4, st2, 12);
      // the Ionic capital: a golden band with a scroll at each end
      cut(o, [[-6.6, 50], [6.6, 50], [6.6, 52.4], [-6.6, 52.4]], -3.3, 3.3, gold[0]); for (const x of [-5.9, 5.9]) cut(o, round(x, 49.6, 2.3), -3.5, 3.5, gold[2]);
      // St George, leaning back so that the whole of him faces the viewer
      const top = 55.8, f = kit(p, 1.55, 0, g + top * LM), lean = .5, L = ([x, y, z]) => [x, y * Math.cos(lean) + z * Math.sin(lean), -y * Math.sin(lean) + z * Math.cos(lean)], A = [-1.2, -.4], B = [-.6, .6], F = [.5, 1.1];
      limb(f, [[6.4, 7.6], [8.6, 6.8], [9.7, 4]], 1.1, ...A, gold[1], L); limb(f, [[-3.2, 9.2], [-6, 9], [-6.6, 6.4]], 1.05, ...A, gold[1], L); limb(f, [[2.6, 5.6], [3.3, 2.6], [1.7, .6]], 1.2, ...A, gold[1], L); // tail and the far legs
      cut(f, [[2.8, 15.8], [7.6, 16.6], [9.8, 13.4], [6.6, 12.8], [8.2, 10.8], [3.2, 11.6]], ...A, gold[1], L); cut(f, [[-2, 1.4], [.6, 4.6], [2.6, 1.4]], ...A, gold[1], L); // the cloak, the dragon's wing
      cut(f, [[6.6, 5.6], [6.2, 8.6], [2.6, 11.4], [-.4, 13.4], [-2, 16.4], [-3.1, 18.3], [-4.4, 17.5], [-7.2, 14.5], [-6.5, 13.6], [-4.6, 14.8], [-3.7, 13], [-4.3, 10.6], [-2.7, 8.6], [1.5, 5.8], [4.2, 4.2]], ...B, gold[0], L); cut(f, [[-3.3, 18.1], [-2.6, 19.7], [-2.1, 18]], ...B, gold[0], L); // the horse
      limb(f, [[-9.2, 4.6], [-7.8, 2.4], [-4, 1.1], [1, .8], [6, 1], [9.6, .7], [10.9, 2.3], [9.8, 3.5]], 1.5, ...B, gold[0], L); cut(f, [[-10.6, 5.3], [-8.2, 5.6], [-8.6, 3.5]], ...B, gold[0], L); cut(f, [[-5, -.4], [5.6, -.4], [4.6, 1], [-4, 1]], ...B, gold[1], L); // the dragon on its mound
      cut(f, [[.5, 11.8], [3.3, 11.4], [3, 15.8], [.6, 16.2]], ...F, gold[2], L); cut(f, round(1.6, 17.5, 1.25, 8), ...F, gold[2], L); limb(f, [[2.2, 11.6], [.8, 8.2], [-.1, 7.7]], 1.1, ...F, gold[2], L); limb(f, [[1.6, 15.2], [-.6, 13.6]], .9, ...F, gold[2], L); // the rider
      limb(f, [[-3.4, 10.2], [-7, 11.6], [-7.9, 8.8]], 1.15, ...F, gold[2], L); limb(f, [[4.6, 5.4], [5.9, 2.4], [4.3, .5]], 1.3, ...F, gold[2], L); limb(f, [[2.6, 21], [-8.7, 4.3]], .55, 1.1, 1.5, gold[2], L); // the near legs and the lance
      if (party) { for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; for (let j = 0; j < 9; j++) { const q = t => [Math.cos(a + t * .5) * 24 * (1 - t), 3 + 50 * t, Math.sin(a + t * .5) * 24 * (1 - t)]; o.bar(q(j / 9), q((j + 1) / 9), .9, lit(['#fff3cf', '#bfe4ff', '#ffd98a'][(i + j) % 3])); } } halo(p, 24, 70, '#cfe6ff', .7); } halo(p, top + 12, 40, '#ffd36a', .7); halo(p, 4, 46, '#ffd9a0', .45);
    }
    if (near(AT.clock)) { // the clock tower in the middle of City Hall's front; kept small, for the square lies right behind it
      const o = kit(AT.clock, .9), st = col('#ffe9c6'); o.box(0, 0, 0, 11, 44, 11, st); o.box(0, 44, 0, 13, 2, 13, col('#e7c596')); o.cyl(0, 36.5, 5.7, .1, .1, .1, st); o.box(0, 33, 5.7, 7, 7, .5, night ? lit('#ffe6a8') : col('#fffaf0')); o.bar([0, 36.5, 6.3], [0, 39, 6.3], .7, col('#4b3b40')); o.bar([0, 36.5, 6.3], [2, 36.5, 6.3], .7, col('#4b3b40')); o.cyl(0, 46, 0, 6.4, 5, 5, cap('#b4674a'), 8); o.cyl(0, 51, 0, 5, 0, 8, cap('#b4674a'), 8); o.bar([0, 58, 0], [0, 70, 0], .7, col('#8c6a58')); o.q([0, 70, 0], [8, 69, 0], [8, 64, 0], [0, 65, 0], col('#ffffff')); }
    LM = 1; const bridges = data.area.filter(o => o.t.man_made === 'bridge'); // decks span bank to bank
    for (const b of [...bridges, ...data.build.filter(o => o.t.man_made === 'bridge')]) { const r = b.r[0]; if (b.id === 1207561125 || b.id === 1307040923 || !hits(r) || r[0][0] < -2500) continue; const pts = r.slice(0, -1), hh = Math.max(...pts.map(p => ground(...p))) + 2.2, tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []), top = C(look.main), side = col('#e2bd8d'); for (const t of tri) low.tri(...t.map(i => [pts[i][0], hh, -pts[i][1]]), top); for (let i = 0; i < r.length - 1; i++) low.quad([r[i][0], hh - 5, -r[i][1]], [r[i + 1][0], hh - 5, -r[i + 1][1]], [r[i + 1][0], hh + 1.4, -r[i + 1][1]], [r[i][0], hh + 1.4, -r[i][1]], side); }
    LM = 1; if (near(AT.peace)) { // Bridge of Peace: a glass canopy in the shape of a wave over a slim deck. It arches over the river, dips where trees of white struts carry it on each bank, and sweeps up to a point at both ends
      const mid = [503.5, -91.4], turn = .0314, bank = (x, z) => ground(mid[0] + x * Math.cos(turn) + z * Math.sin(turn), mid[1] + x * Math.sin(turn) - z * Math.cos(turn)), h = Math.max(bank(-25, 0), bank(59, 0)) + 9, o = kit(mid, 1, turn, h), at = (x, z) => bank(x, z) - h;
      const wh = lit(night ? '#f2fdff' : '#fffaf0'), rib = night ? lit('#a9dbe6') : col('#f0fdf9'), gl = (night ? ['#3f7f96', '#4a8ea4', '#35708a'] : ['#6cc6cb', '#84d3d3', '#5ab8c0']).map(c => col(c, night)), deck = col('#fff3dc'), rail = night ? lit('#bfefff') : col('#c8ecea');
      // Along the canopy, in metres from the middle of the deck: the west end, the dip, the crest, the dip and the east end; then how high its edge and its ridge are there, and how wide it is.
      const X = [-40.5, -25, 17, 59, 74.6], EDGE = [13, -4.5, 12.5, -4.5, 14.5], RIDGE = [13, 8, 19.5, 8, 14.5], WIDE = [[-40.5, 0], [-38.5, 3.6], [-33, 6.4], [-25, 9.2], [-17, 10.4], [-5, 8.6], [5, 7.4], [16, 6.7], [28, 7.1], [40, 8.6], [51, 10.6], [60, 9.4], [68, 6.4], [73, 2.9], [74.6, 0]];
      const wave = (H, x) => { const i = x < X[1] ? 0 : x < X[2] ? 1 : x < X[3] ? 2 : 3, t = (x - X[i]) / (X[i + 1] - X[i]); return i === 0 ? H[1] + (H[0] - H[1]) * (1 - t) ** 1.7 : i === 3 ? H[3] + (H[4] - H[3]) * t ** 1.7 : H[i] + (H[i + 1] - H[i]) * (1 - Math.cos(Math.PI * t)) / 2; };
      const wide = x => { const i = Math.max(1, WIDE.findIndex(q => q[0] >= x)), [a, b] = [WIDE[i - 1], WIDE[i]], t = (x - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t) * .5 + t * .5); };
      const n = 28, m = 6, pt = (i, j) => { const x = X[0] + (X[4] - X[0]) * i / n, e = j / m * 2 - 1, lo = wave(EDGE, x), hi = wave(RIDGE, x); return [x, hi - (hi - lo) * Math.abs(e) ** 2.2, e * wide(x)]; };
      const road = x => { const t = Math.min(1, Math.max(0, (x + 74.6) / 149.2)), ends = at(-74.6, 0) * (1 - t) + at(74.6, 0) * t + .5; return ends + (0 - ends) * Math.min(1, Math.sin(Math.PI * t) * 1.5); };
      for (let i = 0; i < 30; i++) { const a = -75.5 + i * 151 / 30, b = a + 151 / 30, [p, q] = [road(a), road(b)]; o.q([a, p, 2.6], [b, q, 2.6], [b, q, -2.6], [a, p, -2.6], deck); o.q([a, p - 1.3, 2.6], [b, q - 1.3, 2.6], [b, q, 2.6], [a, p, 2.6], deck); for (const z of [-2.6, 2.6]) o.q([a, p, z], [b, q, z], [b, q + 1.2, z], [a, p + 1.2, z], rail); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { o.q(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), gl[(i * 2 + j) % 3]); o.bar(pt(i, j), pt(i + 1, j + 1), .42, rib); o.bar(pt(i + 1, j), pt(i, j + 1), .42, rib); }
      for (const j of [0, m]) for (let i = 0; i < n; i++) o.bar(pt(i, j), pt(i + 1, j), 1.7, wh);
      for (const x of [X[1], X[3]]) for (const s of [-1, 1]) for (const d of [-4.5, 4.5]) o.bar([x, at(x, s * 8.6) - 1, s * 8.6], [x + d, wave(EDGE, x + d), s * wide(x + d)], .9, wh); // the white trees that carry it
      for (const [x0, x1] of [[-2.5, -21.5], [39.1, 57.6]]) for (const s of [-1, 1]) { const f = (t, u) => { const x = x0 + (x1 - x0) * t, z = s * (2 + 14 * t) + u; return [x, (road(x0)) * (1 - t) + (at(x1, s * 16) + .3) * t, z]; }; for (let i = 0; i < 6; i++) { const [t, v] = [i / 6, (i + 1) / 6]; o.q(f(t, 1.5), f(v, 1.5), f(v, -1.5), f(t, -1.5), deck); for (const u of [-1.5, 1.5]) o.q(f(t, u), f(v, u), f(v, u).map((c, k) => k === 1 ? c + 1.2 : c), f(t, u).map((c, k) => k === 1 ? c + 1.2 : c), rail); } } // stairs to the embankments
      for (let i = 0; i < 11; i++) { const x = -66 + i * 12.6; o.box(x, road(x), (i * 7 % 3 - 1) * 1.2, .9, 2.2, .9, col(['#e0523a', '#3f6fb0', '#f4b942', '#4b3b40', '#fffaf0'][i % 5])); } // people crossing
      halo(mid, 12, 54, '#9ff0f4', .5);
    }
    LM = big; if (near(AT.market)) { // Flower market stalls, set a little west of the middle of their square: the east end of the row ran into a house
      const p = AT.market, g = pad(p, 24), o = kit(p, 1, .12, g), fl = ['#f2769a', '#ffd84f', '#fff4d8', '#e8475a', '#b98be0', '#ff9a5c']; for (let i = 0; i < 4; i++) { const x = -27 + i * 13, aw = i % 2 ? '#e6533e' : '#2f9488'; o.box(x, 0, 2, 11, 4, 6, col('#b9794f')); for (let s = 0; s < 5; s++) { const u = x - 6 + s * 2.4, c = snow && s % 2 ? C(white) : col(s % 2 ? '#fff4dc' : aw); o.q([u, 11, 7], [u + 2.4, 11, 7], [u + 2.4, 15.5, -5], [u, 15.5, -5], c); } o.bar([x - 5.5, 0, 6.6], [x - 5.5, 11, 6.6], .7, col('#fff4dc')); o.bar([x + 5.5, 0, 6.6], [x + 5.5, 11, 6.6], .7, col('#fff4dc')); for (let s = 0; s < 12; s++) o.dome(x - 4.6 + (s % 6) * 1.85, 4 + (s > 5 ? 1.2 : 0), s > 5 ? 2 : 4.6, 1.5, col(fl[(s * 5 + i) % 6]), 6); } for (let s = 0; s < 16; s++) o.dome(-28.5 + s * 2.8, .4, 12 + (s % 2) * 2.6, 1.9, col(fl[(s * 7) % 6]), 6); halo(p, 8, 34, '#ffce85', .5);
    }
    const metro = p => { const o = kit(p, 1.5), rd = col('#e0432f'); o.box(0, 0, 0, 9, 4.6, 6, night ? lit('#ffe2a6') : col('#cfe6e4')); o.box(0, 4.6, 0, 10.4, 1, 7.4, rd); o.bar([0, 5, 0], [0, 13, 0], 1, col('#8c6a58'));
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 63, 0, 7); x.fill(); x.fillStyle = '#e0432f'; x.beginPath(); x.arc(64, 64, 55, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '900 78px Arial'; x.textAlign = 'center'; x.fillText('M', 64, 92); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.NoColorSpace; const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx })); m.position.set(...o.W([0, 18.5, 0])); m.scale.set(13 * 1.5 * LM, 13 * 1.5 * LM, 1); m.userData.front = true; scene.add(m); };
    // One sign for each station, by the entrance nearest to it.
    { const doors = data.node.filter(v => v.t.railway === 'subway_entrance').map(v => v.p), away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), put = [AT.metro];
      for (const v of data.node) if (v.t.station === 'subway') { const p = doors.filter(d => away(d, v.p) < 260).sort((a, b) => away(a, v.p) - away(b, v.p))[0] ?? v.p; if (put.every(q => away(q, p) > 300)) put.push(p); }
      for (const p of put) if (near(p)) metro(p); }
    if (near(AT.mother)) { // Mother of Georgia: an aluminium woman on the ridge, a bowl of wine in one hand and a sword in the other; a cut-out like St George
      const p = AT.mother, K = 2.1, o = kit(p, K), al = (night ? ['#b9c4dc', '#7f8cab', '#d5dcec'] : snow ? ['#c3d0dc', '#8fa2b4', '#dfe8f0'] : ['#e6ecee', '#aebcc2', '#ffffff']).map(c => night ? lit(c) : col(c));
      o.cyl(0, -6, 0, 4.4, 3.4, 9, col('#f1d7ae'), 8, col('#e3c79c'));
      const f = kit(p, K, 0, ground(...p) + 3 * K * LM), lean = .36, L = ([x, y, z]) => [x, y * Math.cos(lean) + z * Math.sin(lean), -y * Math.sin(lean) + z * Math.cos(lean)], A = [-.9, -.3], B = [-.3, .5], F = [.5, .9];
      cut(f, [[-2.4, 3.5], [2.4, 3.5], [2.3, 12], [1.6, 16.6], [-1.6, 16.6], [-2.3, 12]], ...A, al[1], L); // the veil and the cloak behind her
      limb(f, [[-2, 13.2], [-3.4, 10.8], [-2.5, 8.8]], 1, ...A, al[1], L); limb(f, [[-1.2, 9.6], [-6.8, 3.4]], .6, ...A, al[1], L); limb(f, [[-3.1, 9.6], [-1.9, 7.9]], .5, ...A, al[1], L); // the arm with the sword, the sword and its guard
      cut(f, [[-2.7, 0], [2.7, 0], [2, 5], [1.35, 9.4], [1.9, 11.6], [2.2, 13.5], [.8, 14.3], [-.8, 14.3], [-2.2, 13.5], [-1.9, 11.6], [-1.35, 9.4], [-2, 5]], ...B, al[0], L); // the dress
      cut(f, round(0, 15.6, 1.25, 10), ...F, al[2], L); cut(f, [[-1, 16.6], [1, 16.6], [.8, 17.5], [-.8, 17.5]], ...F, al[2], L); // the head and the headdress
      limb(f, [[2, 13.2], [3.7, 11.3], [5, 13.3]], 1, ...F, al[2], L); cut(f, [[3.9, 13.5], [6.1, 13.5], [6.6, 14.8], [3.4, 14.8]], ...F, al[2], L); // the arm with the bowl
      halo(p, 22, 20, '#dfe9ff', .35);
    }
    LM = 1; if (near(AT.narikala)) { // Narikala: the wall runs along the mapped outline of the fortress on its ridge, with the towers where they stand; floodlit at night
      const ring = [[600, -712], [601, -728], [608, -718], [613, -706], [619, -695], [621, -682], [632, -673], [636, -661], [624, -657], [617, -646], [605, -636], [594, -631], [573, -619], [560, -637], [538, -646], [524, -640], [513, -635], [495, -629], [479, -634], [475, -647], [495, -652], [510, -655], [524, -667], [536, -676], [549, -671], [561, -689], [580, -696], [600, -712]];
      const st = ['#e0b27c', '#d6a671', '#e8bd88'].map(c => col(c, night)), top = cap('#ecc694'); let n = 0;
      for (let i = 0; i < ring.length - 1; i++) { const a = ring[i], b = ring[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / 7)); for (let j = 0; j < m; j++, n++) kit([a[0] + (b[0] - a[0]) * (j + .5) / m, a[1] + (b[1] - a[1]) * (j + .5) / m], 1, Math.atan2(b[1] - a[1], b[0] - a[0])).box(0, -8, 0, L / m * 1.06, 18 + (n % 2) * 3.4, 3.6, st[n % 3], top); }
      for (const [x, y, r, h, square] of [[477, -641, 9.5, 36], [636, -663, 7, 30], [573, -620, 6.5, 27], [600, -713, 6, 26], [559, -703, 11, 31, 1], [516, -706, 11, 29, 1], [524, -641, 6, 25], [536, -676, 5.5, 24]]) { const t = kit([x, y], 1, .3);
        if (square) { t.box(0, -8, 0, r, h, r, st[1], top); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) t.box(u * r * .36, h - 8, v * r * .36, r * .28, 2.6, r * .28, st[0], top); } else { t.cyl(0, -8, 0, r, r * .9, h, st[0], 10, top); t.cyl(0, h - 8, 0, r * .9, r * .9, 2.4, st[2], 10, col('#b98a60', night)); } }
      halo(AT.narikala, 16, 95, '#ffc774', .45);
    }

    LM = big; if (near(AT.chronicle)) { // Chronicle of Georgia: sixteen bronze pillars on a terrace above the Tbilisi Sea
      const p = AT.chronicle, g = pad(p, 34), o = kit(p, 1, 0, g), st = col('#f1ddba'), lo = col('#b9a184'), br = col('#6f7f74'), dk = col('#55645c');
      for (let i = 0; i < 5; i++) o.box(0, i * 1.1, 1 - i * .9, 50 - i * 2.4, 1.1, 34 - i * 2, st);
      for (const z of [-8, 4]) for (let i = 0; i < 8; i++) { const x = -17.5 + i * 5; o.box(x, 5.5, z, 3.1, 8, 3.1, lo); o.box(x, 13.5, z, 3.3, 19, 3.3, i % 2 ? br : dk, br); o.box(x, 32.5, z, 4, 2, 4, dk); }
      halo(p, 18, 56, '#ffd39a', .5); }

    LM = big; // --- Kojori
    const pine = (o, x, z, k = 1) => { const c = snow ? C('#9dbcc0') : C(look.pine[0]); o.cyl(x, 2 * k, z, 4 * k, 0, 8 * k, c, 6); o.cyl(x, 6 * k, z, 3 * k, 0, 7 * k, snow ? C('#dbe8ee') : C(look.pine[1]), 6); };
    /** The New Year tree: three tiers, lights up a spiral and a star. */
    const fir = (p, k) => {
      const t = kit(p, k); for (const [y, r, h] of [[0, 9, 12], [7, 7.2, 11], [14, 5, 10]]) t.cyl(0, y, 0, r, 0, h, col(y === 7 ? '#2f8a66' : '#277a5c', true), 10);
      for (let i = 0; i < 40; i++) { const u = i / 40, a = i * 2.4, r = 8.4 * (1 - u) + .6; t.dome(Math.cos(a) * r, 1.5 + u * 21, Math.sin(a) * r, .62, lit(['#ffd35c', '#ff6a55', '#7fe9ff', '#fff3c9'][i % 4]), 5); }
      t.bar([0, 23, 0], [0, 27.5, 0], 1.6, lit('#ffe27a')); t.bar([-2.2, 25.4, 0], [2.2, 25.4, 0], 1.6, lit('#ffe27a')); halo(p, 12 * k, 29 * k, '#ffd98c', .8);
    };
    if (party) { // Rustaveli Avenue at New Year: the tree by Parliament and lights over the street
      if (near(AT.tree)) fir(AT.tree, 1.35);
      for (const [x, y, a] of GARLANDS) if (near([x, y])) {
        const o = kit([x, y], 1 / LM, a), top = t => [(t - .5) * 34, 17 - 5.5 * (1 - (2 * t - 1) ** 2), 0];
        for (const t of [0, 1]) o.bar([top(t)[0], -1, 0], [top(t)[0], 17.5, 0], .7, col('#5a6070'));
        for (let i = 0; i < 10; i++) o.bar(top(i / 10), top((i + 1) / 10), 1.15, lit(['#ffd98a', '#fff3cf', '#ffc46b', '#cfe8ff'][i % 4]));
      }
    }
    if (near(AT.fountain)) { // Fountain square
      const p = AT.fountain, g = pad(p, 40), o = kit(p, 1.35, 0, g), st = col('#fff3dc'), wa = night ? lit('#8fe3f2') : col('#62c3cf'); o.ring(.4, 22, 28, C(look.park)); o.ring(.3, 14, 15, col('#e6c390')); o.cyl(0, 0, 0, 12.4, 12, 3, st, 28, st); o.disc(0, 3.2, 0, 10.4, wa); o.cyl(0, 3, 0, 2, 1.6, 5, st, 12); o.cyl(0, 7.6, 0, 2, 5.6, 2, st, 16, wa); o.cyl(0, 9, 0, 1, .8, 4, st, 10);
      const jet = night ? lit('#e6fbff') : col('#ffffff'); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, pt = t => [Math.cos(a) * 8.4 * t, 13 + 9 * t - 18 * t * t, Math.sin(a) * 8.4 * t]; for (let j = 0; j < 5; j++) o.bar(pt(j / 5), pt((j + 1) / 5), .75, jet); } o.bar([0, 13, 0], [0, 19, 0], 1.1, jet);
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .4; o.box(Math.cos(a) * 18.5, .5, Math.sin(a) * 18.5, 4.4, 1.8, 1.8, col('#b9794f')); } for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; o.dome(Math.cos(a) * 25, .4, Math.sin(a) * 25, 1.9, col(['#e8604c', '#f6c04d', '#f4909a'][i % 3]), 6); } halo(p, 8, 60, '#bff2ff', .5);
      if (party) fir([p[0] - 52 * LM, p[1] - 14 * LM], 2.1);
    }
    if (near(AT.gate)) { // Kojori's entry monument stands on the inside of the hairpin, clear of the road
      LM = 1; const p = AT.gate, g = ground(...p) + .6, o = kit(p, 1.75, .1, g), wh = col('#fffaf2'), pk = col('#efb9a8'), pk2 = col('#e39f8f'), tl = cap('#b98268');
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = s * (3 + i * 2.6), z = -2 + (i / 5) ** 2 * 2.6; o.box(x, -4, z, 2.8, 13.4 + i * .16, 1.5, wh, tl); o.box(x, 9.4 + i * .16, z, 2.9, .9, 2.5, tl); if (i > 0) o.box(x, 2 + (i % 2) * .5, z + .9, 2.6, 5.8, .5, i % 2 ? pk : pk2); }
      o.box(0, -4, -1, 5.4, 29, 4.4, wh); o.box(0, 25, -1, 6.2, 1.2, 5.2, cap('#d9663f')); o.cyl(0, -3, 3.4, 8, 8, 3.4, col('#f5e2c2'), 22, C(look.park));
      const c = document.createElement('canvas'); c.width = 128; c.height = 640; const x = c.getContext('2d'); x.fillStyle = '#35414a'; x.font = '900 108px "Noto Sans Georgian","Arial Unicode MS",sans-serif'; x.textAlign = 'center'; [...'კოჯორი'].forEach((l, i) => x.fillText(l, 64, 92 + i * 100)); const tx = new THREE.CanvasTexture(c); tx.anisotropy = 8; tx.colorSpace = THREE.NoColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(4 * 1.75, 20 * 1.75), new THREE.MeshBasicMaterial({ map: tx, transparent: true })); m.position.set(...o.W([0, 13.4, 1.4])); m.rotation.y = .1; m.userData.front = true; scene.add(m); halo(p, 26, 40, '#ffe2b0', .45); LM = big;
    }
    if (near(AT.justice)) { // Public Service Hall: seven glass blocks around a hall, under eleven white petals on branching columns
      const o = kit(AT.justice, 1.06 / LM, .14), shell = C(snow ? '#e9ebf4' : night ? '#d8cbe0' : '#ece7e2'), rim = col('#f1e4cf'), under = night ? lit('#d9a878') : col('#dcbf98'), post = col('#fff8ea');
      const glass = night ? lit('#ffd387') : col('#5d9b9c'), glass2 = night ? lit('#f3b766') : col('#4a8589'), fin = night ? lit('#ffe9b8') : col('#c9e2cf'), slab = col('#f6ead2'), UP = 1.28;
      const block = (a, b, n0, n1, floors) => { // u east, n north, in the building's own frame
        const h = floors * 5.2 * UP, w = b - a, d = n1 - n0, x = (a + b) / 2, z = -(n0 + n1) / 2; o.box(x, -5, z, w, h + 5, d, glass, slab);
        for (let f = 0; f <= floors; f++) o.box(x, f * 5.2 * UP - .5, z, w + .9, 1, d + .9, slab);
        for (let f = 0; f < floors; f++) { for (let i = 0; i < w / 3.4; i++) { const q = (i * 7 + f * 3) % 5; if (q < 3) o.box(a + 1.7 + i * 3.4, f * 5.2 * UP + .5, z, 1.3, 5.2 * UP - 1, d + .5, q ? fin : glass2); } for (let i = 0; i < d / 3.4; i++) { const q = (i * 3 + f * 2) % 5; if (q < 3) o.box(x, f * 5.2 * UP + .5, -(n0 + 1.7 + i * 3.4), w + .5, 5.2 * UP - 1, 1.3, q ? fin : glass2); } }
      };
      block(-12, 19, 46, 66, 3); block(-27, -7, 22, 48, 4); block(-39, -19, -8, 27, 3); block(-27, -4, -49, -10, 4); block(-9, 22, -67, -47, 3); block(21, 47, -52, 14, 3); block(9, 33, 14, 48, 4); block(-20, 22, -20, 22, 2);
      /** A petal: a thin leaf-shaped shell, highest near its inner end and dipping outwards. */
      const petal = (u, n, dir, L, W, top, sag, dip) => {
        const co = Math.cos(dir), si = Math.sin(dir), N = 44, R = 9, at = (k, t, lift) => { const e = Math.cos(t), f = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 1.22, l = L / 2 * k * e, w = W / 2 * k * f * (1 + .2 * e), v = l / L + .5; return [u + l * co - w * si, (top - sag * (2 * w / W) ** 2 - dip * v ** 2.2 - sag * .5 * (1 - v) ** 4) * UP + lift, -(n + l * si + w * co)]; };
        for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, b = (i + 1) / N * 2 * Math.PI; for (let j = 0; j < R; j++) { const p = j / R, q = (j + 1) / R; if (j) o.q(at(p, a, 0), at(q, a, 0), at(q, b, 0), at(p, b, 0), shell); else o.t(at(0, a, 0), at(q, a, 0), at(q, b, 0), shell); } o.q(at(1, a, -1.3), at(1, b, -1.3), at(1, b, .1), at(1, a, .1), rim); o.t(at(1, b, -1.3), at(1, a, -1.3), at(0, a, -2.6), under); o.t(at(1, b, -1.3), at(0, a, -2.6), at(0, b, -2.6), under); }
        return at;
      };
      const tree = (at, k) => { const [x, , z] = at(k, 0, 0), y = at(k, 0, -2)[1], fork = y * .55; o.bar([x, -4, z], [x, fork, z], 1.9, post); for (const t of [-1, -.4, .4, 1]) { const q = at(k + (Math.abs(t) > .5 ? .08 : -.2), t * .55, -1.6); o.bar([x, fork - 1, z], q, 1.2, post); } };
      // the low ring, from the back to the front so each one overlaps the next
      for (const [u, n, dir, L, W, top] of [[6, 52, 1.62, 54, 46, 27], [-25, 40, 2.35, 54, 44, 29], [31, 34, .7, 56, 44, 28], [-34, 8, 3.0, 56, 46, 26], [40, -4, -.1, 58, 48, 27], [-27, -30, 3.8, 58, 46, 28], [33, -40, -.8, 56, 46, 26], [4, -52, -1.5, 56, 48, 27]]) tree(petal(u, n, dir, L, W, top, 4.6, 7), .66);
      // three high ones over the hall
      for (const [u, n, dir, L, W, top] of [[12, 20, 1.0, 64, 50, 34], [-16, 6, 2.9, 64, 50, 35.5], [8, -16, -1.15, 68, 52, 37]]) petal(u, n, dir, L, W, top, 5, 5.5);
      for (const [i, c] of ['#fffaf0', '#e0483a', '#3f6fb0', '#fffaf0', '#e0483a'].entries()) { const x = -34 + i * 5, z = 78; o.bar([x, -1, z], [x, 13, z], .6, post); o.q([x, 10, z], [x + 4.2, 9.6, z], [x + 4.2, 12.4, z], [x, 12.8, z], col(c)); }
      halo(AT.justice, 12, 95, '#ffc774', .55);
    }
    if (near(AT.udzo)) { // Udzo monastery, after aerial photos: a walled ridge with two churches, a belfry and the brothers' house
      const p = AT.udzo, at = (x, y, k, rot = 0) => kit([p[0] + x, p[1] + y], k / LM, rot), rf = cap('#dd6b42'), rf2 = cap('#cf5f3c'), gold = col('#f2c14e'), hole = night ? lit('#ffcf7a') : col('#5b4a4c'), brick = col('#c67a5c'), brick2 = col('#b56a50'), stone = col('#e6cfa4'), band = col('#c39a72');
      const cross = (o, x, y, z, h = 2) => { o.bar([x, y, z], [x, y + h, z], .3, gold); o.bar([x - h * .3, y + h * .62, z], [x + h * .3, y + h * .62, z], .3, gold); };
      { // the wall: pale rough stone, following the ridge
        const tint = ['#f4ecdc', '#e6dac6', '#efe3cf', '#dccfba'].map(c => col(c)), top = cap('#fbf5e8'), w = UDZO.wall; let n = 0;
        for (let i = 0; i < w.length - 1; i++) { const [a, b] = [w[i], w[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / 6)), rot = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let j = 0; j < m; j++) { const t = (j + .5) / m, o = at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1, rot), h = 6 + (n * 5 % 3) * .5; o.box(0, -6, 0, L / m * 1.08, 6 + h, 2.4, tint[n++ % 4], top); } }
      }
      { // St George: a plain hall of mixed stone and brick under a tiled roof
        const o = at(0, 0, 2.9, -.11); o.box(0, -4, .3, 12.4, 4.3, 9, col('#f0dfc0')); o.box(0, -4, 0, 9.8, 9.8, 6.4, stone); for (let i = 0; i < 9; i++) o.box(-4.1 + (i % 5) * 2 + (i > 4 ? .9 : 0), 1 + (i % 3) * 1.5, 3.25, 1.5, 1, .12, i % 2 ? col('#d9a27a') : col('#d3b98e')); o.box(4.95, 1, 0, .12, 3.6, 4.6, col('#d08a68')); o.box(-2, .3, 3.3, 1.2, 2.5, .2, hole); o.box(2.6, 2.6, 3.3, .5, 1.3, .2, hole); o.gable(0, 5.8, 0, 9.8, 2.7, 6.4, rf, .6, stone); cross(o, 4.6, 8.3, 0, 1.7);
      }
      { // the belfry: six brick posts, open arches, a pointed cap
        const o = at(-13.5, -27, 3.1), v = i => [Math.cos(i / 6 * 6.283 + .52) * 1.75, -Math.sin(i / 6 * 6.283 + .52) * 1.75]; o.cyl(0, -4, 0, 2, 2, 5.6, brick, 6); for (let i = 0; i < 6; i++) { const [x, z] = v(i), [x2, z2] = v(i + 1); o.bar([x, 1.4, z], [x, 4.4, z], .62, brick2); o.bar([x, 4.2, z], [x2, 4.2, z2], .8, brick); } o.dome(0, 2.6, 0, .75, col('#8a6a3a'), 8, 1.1); o.cyl(0, 4.5, 0, 2.5, 0, 2.7, cap('#a5533f'), 6); cross(o, 0, 7, 0, 1.4);
      }
      for (const [x, y, rot, L, door] of [[-32, 76, .57, 13, 0], [-8, 72, -.785, 15, 1]]) { // the brothers' house: two wings, pale stone with dark courses
        const o = at(x, y, 2.4, rot); o.box(0, -5, 0, L, 11.6, 6.2, col('#f0dfbf')); for (const h of [1, 2.9, 4.8]) o.box(0, h, 0, L + .16, .3, 6.36, band); for (let i = 0; i < 5; i++) for (const h of [1.5, 4]) { const u = -L / 2 + (i + .7) * L / 5.4; o.box(u, h - (door && i === 1 && h < 2 ? 1.6 : 0), 3.2, door && i === 1 && h < 2 ? 1.3 : .8, door && i === 1 && h < 2 ? 2.7 : 1.1, .2, hole); } for (const e of [-1, 1]) o.box(e * L / 2, 4, 0, .3, 1.1, .8, hole); o.gable(0, 6.6, 0, L, 2, 6.2, rf, .7, col('#f0dfbf'));
      }
      { const o = at(-18, 80, 2.4); o.box(0, 6, 0, .9, 4.4, .9, brick2); } // chimney where the wings meet
      { // the brick church behind: tall nave, low aisle, round apse to the east
        const o = at(-36, 141, 2.7, -.55); o.box(-.5, -5, 0, 10, 14, 5.4, brick); o.gable(-.5, 9, 0, 10, 2.4, 5.4, rf2, .5, brick); o.box(-1.2, -5, 4, 8, 9.4, 3, brick2); o.q([-5.6, 4.2, 5.9], [3.2, 4.2, 5.9], [3.2, 6.6, 2.6], [-5.6, 6.6, 2.6], rf2); o.cyl(4.4, -5, 0, 2.7, 2.7, 12.6, brick, 10); o.cyl(4.4, 7.6, 0, 3.2, 0, 2.8, rf2, 10); for (let i = 0; i < 4; i++) o.box(-4.2 + i * 2.1, 6.9, 2.75, .6, 1.3, .16, hole); for (const a of [-.2, .7, 1.5]) o.box(4.4 + Math.cos(a) * 2.72, 3.4, Math.sin(a) * 2.72, .5, 1.9, .5, hole); cross(o, -5, 11.2, 0, 1.8);
      }
      { const o = at(10, 100, 2.4, .86); o.box(0, -4, 0, 9, 6.6, 4, col('#c9a27c')); o.gable(0, 2.6, 0, 9, 1.3, 4, cap('#b5654a'), .5, col('#c9a27c')); }
      { const o = at(20.5, 5, 2.3, .1), gn = cap('#4f9a6b'); for (const [x, z] of [[-1.6, 1.2], [1.6, 1.2], [-1.6, -1.2], [1.6, -1.2]]) o.bar([x, -2, z], [x, z > 0 ? 1.8 : 2.8, z], .25, col('#8a5d3f')); o.q([-2, 1.8, 1.6], [2, 1.8, 1.6], [2, 2.9, -1.6], [-2, 2.9, -1.6], gn); }
      for (const [x, y, k] of [[-13, -44, 1], [2, -27, .9], [-18, 46, 1], [-12, 48, 1], [-6, 49, 1], [0, 48, 1], [13, 2, 1.2], [16, 30, 1], [-20, 12, .8], [-17, -50, .9]]) { const o = at(x, y, 2 * k); o.dome(0, -.4, 0, 1.5, snow ? C('#e3edf2') : C(look.leaf[(x & 3) % 3]), 8, .95); }
      for (const [x, y, rot, L, h, c] of [[31, 74, 1.1, 5.4, 2.3, '#f7f5ef'], [22, 68, .5, 3.8, 1.2, '#4c6a9a']]) { const o = at(x, y, 1.9, rot); o.box(0, .5, 0, L, h, 2, col(c)); o.box(-.1, .5 + h * .5, 0, L * .8, h * .36, 2.1, col('#4a5666')); if (h < 2) o.box(-.2, 1.5, 0, L * .5, .8, 1.8, col('#4a5666')); for (const e of [-1, 1]) o.box(e * L * .3, .1, 0, .8, .8, 2.15, col('#3b3f4a')); }
      halo([p[0], p[1]], 6, 46, '#ffc774', .45); halo([p[0] - 14, p[1] + 74], 6, 46, '#ffc774', .4); halo([p[0] - 36, p[1] + 141], 10, 36, '#ffc774', .35);
    }
    if (near(AT.azeula)) { // Azeula: a ruined fortress grown out of a jagged crag, a stair up to its gate and a flag on the keep
      const p = AT.azeula, K = 1.55, o = kit(p, K), k = K * LM, g0 = ground(...p), G = (a, c) => (ground(p[0] + a * k, p[1] - c * k) - g0) / k; // G: the terrain under a local point
      const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, hash = (i, j, s = 0) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
      const rock = ['#bfb1a3', '#ad9f94', '#cdbfae', '#9f9188'].map(c => col(c)), lich = col('#d49a52'), scree = C(look.rock), gr = snow ? C(white) : C(look.park), bare = snow ? C(white) : col('#d9cab4');
      const stone = ['#f0d8ac', '#e4c898', '#f6e2ba'].map(c => col(c)), shade = col('#8e6f5c'), dark = night ? lit('#ffcf7a') : col('#6f5548');
      // The crag is a height field: a long ridge, a summit knob for the citadel, a west shoulder for the lower yard, spurs and two loose rocks. [x, z, rx, rz, height, flat share, seed]
      const PEAKS = [[0, 0, 33, 14, 19, .55, 1.1], [12, -2, 18, 11.5, 29, .68, 2.3], [-25, 3, 14, 9, 14, .62, 3.1], [31, 5, 12, 8, 9, .4, 4.7], [3, 13, 9, 6, 8, .4, 5.9], [-45, 9, 6, 5, 6, .3, .4], [47, 11, 5, 4, 5, .3, 2.9]];
      const hill = (x, z) => { let m = 0; for (const [cx, cz, rx, rz, h, f, s] of PEAKS) { const dx = (x - cx) / rx, dz = (z - cz) / rz, t = Math.atan2(dz, dx), d = Math.hypot(dx, dz) * (1 + .15 * Math.sin(3 * t + s) + .08 * Math.sin(7 * t + s * 2)); if (d < 1) m = Math.max(m, h * (1 - sm(f, 1, d))); } return m; };
      const strata = h => { const s = 4.2, q = Math.floor(h / s), f = h / s - q; return (q + sm(.2, .8, f) * .6 + f * .4) * s; }, at = (x, z) => strata(hill(x, z)) + G(x, z);
      const X0 = -56, Z0 = -22, st = 3.1, nx = 36, nz = 15, V = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = X0 + (i + (hash(i, j) - .5) * .75) * st, z = Z0 + (j + (hash(i, j, 1) - .5) * .75) * st, h = hill(x, z); V.push([x, h > .02 ? strata(h) + (hash(i, j, 2) - .5) * 2 * Math.min(1, h / 5) : 0, z]); }
      const face = (A, B, D, n) => { if (A[1] + B[1] + D[1] < .02) return; const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2], up = Math.abs(uz * vx - ux * vz) / Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), top = Math.max(A[1], B[1], D[1]);
        let c; if (up > .78 && top > 2.5) c = (top > 22 ? bare : gr).clone().multiplyScalar(.96 + (n % 3) * .03); else { c = rock[n % 4].clone().multiplyScalar(.92 + (n * 7 % 5) * .03); if (n % 13 < 2) c.lerp(lich, snow ? .15 : .38); if (top < 4) c.lerp(scree, .45); if (snow && up > .5) c.lerp(C(white), .5); }
        const L = P => [P[0], P[1] + G(P[0], P[2]) - (P[1] < .02 ? .7 : 0), P[2]]; o.t(L(A), L(B), L(D), c); };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = V[j * (nx + 1) + i], b = V[j * (nx + 1) + i + 1], c = V[(j + 1) * (nx + 1) + i + 1], d = V[(j + 1) * (nx + 1) + i], n = i * 5 + j * 3; if ((i + j) % 2) { face(a, b, c, n); face(a, c, d, n + 1); } else { face(a, b, d, n); face(b, c, d, n + 1); } }
      // Walls stand on the rock wherever they go. A piece is a slab between two points with its own height at each end.
      const wall = (a, b, ha, hb, c, th = 2.2) => { const ya = at(...a), yb = at(...b), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ex = -(b[1] - a[1]) / L * th / 2, ez = (b[0] - a[0]) / L * th / 2, lo = Math.min(ya, yb) - 5, base = Math.max(ya, yb);
        const A0 = [a[0] + ex, lo, a[1] + ez], A1 = [a[0] - ex, lo, a[1] - ez], B0 = [b[0] + ex, lo, b[1] + ez], B1 = [b[0] - ex, lo, b[1] - ez], up = (P, y) => [P[0], y, P[2]], ta = base + ha, tb = base + hb, lid = c.clone().lerp(C('#ffffff'), snow ? .8 : .22);
        o.q(A0, B0, up(B0, tb), up(A0, ta), c); o.q(B1, A1, up(A1, ta), up(B1, tb), c.clone().lerp(shade, .3)); o.q(A1, A0, up(A0, ta), up(A1, ta), c); o.q(B0, B1, up(B1, tb), up(B0, tb), c); o.q(up(A0, ta), up(B0, tb), up(B1, tb), up(A1, ta), lid); };
      // A ruin is a chain of such pieces, each a little higher or lower than the line through the heights given.
      const ruin = (pts, hs, th) => { for (let i = 0; i < pts.length - 1; i++) { const n = Math.max(1, Math.round(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 3.6)); for (let j = 0; j < n; j++) { const e = t => [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t], h = hs[i] + (hs[i + 1] - hs[i]) * (j + .5) / n + (hash(i, j, 9 + pts[0][0]) - .5) * 1.5; if (h > .6) wall(e(j / n - .04), e((j + 1) / n + .04), h, h, stone[(i + j) % 3], th); } } };
      // the citadel: a ring of wall round the summit, breached at the front
      ruin([[13, -6.5], [8.5, -7.6], [3.5, -6.6], [1.5, -3.5]], [8, 6.5, 6, 7]); ruin([[2.5, 2], [5, 3.6], [8.5, 4.6]], [6, 5, 3.4]); ruin([[10.6, 4.4], [13, 3.4]], [2.2, 5]);
      // the keep: a solid stump, tall at the back and torn open towards the viewer
      { const y = Math.max(at(13, -6.5), at(22, -6.5), at(22, 1.5), at(13, 1.5)); o.box(17.5, y - 14, -2.5, 9, 23, 8, stone[1], shade);
        const c = [[13, -6.5], [22, -6.5], [22, 1.5], [13, 1.5]], hs = [[22, 24], [24, 12.5], [12.5, 10], [10.5, 22]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], n = 3; for (let j = 0; j < n; j++) { const e = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h = t => hs[i][0] + (hs[i][1] - hs[i][0]) * t + (j && j < n ? (hash(i, j, 5) - .5) * 2.4 : 0), q = y - Math.max(at(...e(j / n)), at(...e((j + 1) / n))); wall(e(j / n), e((j + 1) / n), q + h(j / n), q + h((j + 1) / n), stone[(i + j) % 3], 1.8); } }
        for (const [x, h, w] of [[15.4, 3.4, 1], [19.6, 5.2, 1]]) o.box(x, y + h, 1.5, w, 2.8, .5, dark); o.box(22, y + 4.4, -2.5, .5, 2.6, 1, dark); o.box(17.5, y + 15.5, -6.5, 1.3, 3.2, 2.2, dark); }
      // the round tower at the west end of the citadel, half of it gone
      { const hs = [10, 11, 9, 6.5, 3, 2.5, 4.5, 8], q = i => [1.6 + Math.cos(i / 8 * 6.283) * 3.3, -.8 - Math.sin(i / 8 * 6.283) * 3.3], y = at(1.6, -.8); o.cyl(1.6, y - 6, -.8, 3.3, 3.3, 8, stone[1], 8, shade); for (let i = 0; i < 8; i++) wall(q(i), q(i + 1), hs[i], hs[(i + 1) % 8], stone[i % 3], 1.4); }
      // the lower yard on the west shoulder, with the gate the stair climbs to
      ruin([[-35, 5], [-30, 7.6], [-24.6, 8.4]], [4, 5, 5.5]); ruin([[-19.4, 8], [-16, 6], [-14, 1.5]], [5.5, 4.5, 3.4]); { const y = Math.max(at(-24, 8.4), at(-20, 8.2)); for (const x of [-24, -20]) o.box(x, y - 5, 8.3, 1.9, 13.6, 2.4, stone[x & 1 ? 0 : 2]); o.box(-22, y + 6.6, 8.3, 5.9, 2, 2.4, stone[1], stone[2]); o.box(-22, y - 1, 8.3, 2.2, 7.4, 1.4, dark); }
      // the iron stair in three flights
      { const iron = col('#6b5c58'), way = [[-33, 22, 0], [-24, 19, 4], [-31, 15, 8], [-22, 11.5, 12.5]].map(([x, z, h]) => [x, Math.max(at(x, z) + .8, G(x, z) + h), z]); for (let i = 0; i < way.length - 1; i++) { o.bar(way[i], way[i + 1], 1.5, iron); o.bar([way[i][0], way[i][1] + 1.7, way[i][2]], [way[i + 1][0], way[i + 1][1] + 1.7, way[i + 1][2]], .35, iron); } }
      // the flag of Georgia on the keep, and the cross on the far rock
      { const y = Math.max(at(13, -6.5), at(22, -6.5)) + 22, w = C('#ffffff'), r = C('#e0392f'), x0 = 13.4, z = -6.4, F = (a, b, c, d, s, dz = 0) => o.q([x0 + a, y + b - a * .08, z + dz], [x0 + c, y + b - c * .08, z + dz], [x0 + c, y + d - c * .08, z + dz], [x0 + a, y + d - a * .08, z + dz], s);
        o.bar([x0, y - 1, z], [x0, y + 11, z], .5, col('#fff4dc')); F(0, 11, 7.6, 6, w); F(0, 9.1, 7.6, 7.9, r, .1); F(3.2, 11, 4.4, 6, r, .1); for (const [a, b] of [[1.2, 9.8], [5.6, 9.8], [1.2, 6.7], [5.6, 6.7]]) F(a, b + .5, a + .8, b - .3, r, .1); }
      { const y = at(-45, 9); o.bar([-45, y, 9], [-45, y + 9, 9], .8, col('#8c6a58')); o.bar([-47.4, y + 6.4, 9], [-42.6, y + 6.4, 9], .8, col('#8c6a58')); }
      halo([p[0] + 17.5 * k, p[1] + 2.5 * k], 50, 15, '#ffcf95', .4);
    }
    if (near(AT.bioli)) { // Bioli: the main house is a grass wave with a glass front
      const p = [-6815, -3081], o = kit(p, 1.35, .3), gl = night ? lit('#ffe0a0') : col('#bfe3e0'), ed = col('#fff3dc'), gr = (t, k) => snow ? C(white).multiplyScalar(1 - k * .03) : C(look.park).lerp(C(look.meadow), .25 + .3 * t).multiplyScalar(1 - k * .03), n = 16, m = 6, pt = (i, j, lift = 0) => { const u = i / n * 2 - 1, v = j / m; return [u * 33, Math.max(-3, (1 - u * u) * 15 * Math.sin((1 - v) * 1.45) + lift - 1.5), 15 - v * 34 + (1 - u * u) * (1 - v) * 7]; };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) o.q(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), gr(j / m, (i + j) % 2)); for (let i = 0; i < n; i++) { const a = pt(i, 0), b = pt(i + 1, 0), dn = (q, d) => [q[0], q[1] - d, q[2]]; o.q(dn(a, 2), dn(b, 2), b, a, ed); if (i > 2 && i < n - 3) { const z = q => [q[0] * .96, -4, q[2] - 3], w = q => [q[0] * .96, q[1] - 1.6, q[2] - 3]; o.q(z(a), z(b), w(b), w(a), gl); o.bar(z(a), w(a), .6, ed); } } o.disc(0, .2, 34, 13, col('#fff3dc'), 24, .5); halo(p, 8, 70, '#ffd08a', .4);
    }
    if (near(AT.memorial)) { const o = kit(AT.memorial, 2.4), s = col('#f4e6cf'); o.cyl(0, -3, 0, 7, 6.6, 4, s, 16); o.box(0, 1, 0, 2, 11, 2, s); o.box(0, 7.4, 0, 6.6, 1.9, 2, s); }
    if (near(AT.farm)) { // Kiketi Farm: carved-balcony house, paddock with horses, rose beds and vines among the mapped sheds
      LM = 1; const p = AT.farm, at = (x, y, k = 1.7, r = 0) => kit([p[0] + x, p[1] + y], k, r), wd = col('#b98558'), dk = col('#8a5d3f'), pl = col('#f3ddb4'), gy = cap('#8f9a9c');
      const h = at(-148, 113, 1.9, .2); h.box(0, -5, 0, 22, 10, 10, pl); h.box(0, 5, 0, 22, 6, 10, wd); h.box(0, 4.6, 6.4, 23, .7, 4, dk); for (let i = 0; i < 8; i++) { const x = -11 + i * 3.14; h.bar([x, -3, 8], [x, 11.4, 8], .6, dk); } h.box(0, 5.4, 8, 22.6, 1.8, .3, pl); for (let i = 0; i < 5; i++) { h.box(-8.4 + i * 4.2, 6.4, 5.1, 1.8, 3.4, .3, night ? lit('#ffd78f') : col('#4d7f86')); h.box(-8.4 + i * 4.2, -.6, 5.1, 1.8, 3.6, .3, night ? lit('#ffd78f') : col('#4d7f86')); } h.gable(0, 11.2, 1.8, 23, 4.6, 14, gy, .8, wd);
      const fence = (x0, y0, x1, y1) => { const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 7); for (let i = 0; i < n; i++) { const q = t => [p[0] + x0 + (x1 - x0) * t, p[1] + y0 + (y1 - y0) * t], a = q(i / n), b = q((i + 1) / n), A = [a[0], ground(...a), -a[1]], B = [b[0], ground(...b), -b[1]], k = kit([0, 0], 1, 0, 0); k.bar([A[0], A[1] - 1, A[2]], [A[0], A[1] + 5, A[2]], 1, wd); for (const u of [2, 4]) k.bar([A[0], A[1] + u, A[2]], [B[0], B[1] + u, B[2]], .7, wd); } };
      for (const r of [[28, 92, 84, 92], [84, 92, 84, 166], [84, 166, 28, 166], [28, 166, 28, 92], [-60, -150, 60, -158], [60, -158, 56, -206], [56, -206, -64, -198], [-64, -198, -60, -150]]) fence(...r);
      for (const [x, y, c, f] of [[44, 112, '#8a5236', 1], [66, 140, '#fff0da', -1], [-36, -172, '#5d3d33', 1], [-4, -186, '#a5683f', -1], [30, -174, '#fff0da', 1]]) { const h2 = at(x, y, 1.9), m = col(c); h2.box(0, 2.6, 0, 5.4, 2.4, 1.9, m); for (const [a, b] of [[-2, .6], [2, .6], [-2, -.6], [2, -.6]]) h2.bar([a, -.4, b], [a, 2.8, b], .7, m); h2.bar([f * 2.4, 4.4, 0], [f * 4, 7, 0], 1.4, m); h2.box(f * 4.7, 6.4, 0, 2.4, 1.2, 1.1, m); h2.bar([-f * 2.7, 4.4, 0], [-f * 3.7, 1.6, 0], .6, m); }
      for (let r = 0; r < 7; r++) for (let i = 0; i < 13; i++) at(-190 + i * 7, -20 - r * 12).dome(0, 0, 0, 1.6, snow ? C('#e3edf2') : C(look.leaf[r % 3]), 6); halo(p, 10, 60, '#ffd08a', .35); LM = big;
    }
    if (near(AT.lost)) { const o = kit(AT.lost, 2, -.2), wd = col('#a8704a'); o.box(0, -5, 0, 10, 8, 8, wd); o.gableZ(0, 3, 0, 10, 9, 8, cap('#6f4f40'), 1.6, wd); o.box(0, -.4, 4.2, 2.4, 4, .3, night ? lit('#ffd78f') : col('#ffe9b8')); for (const [a, b] of [[-11, 4], [12, 3], [10, -6]]) pine(o, a, b, .6); halo(AT.lost, 6, 34, '#ffc774', .6); }
    if (low.p.length) scene.add(low.mesh(solid)); const body = soup.mesh(solid); body.userData.front = true; scene.add(body); if (glowSoup.p.length) { const m = glowSoup.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.userData.front = true; m.castShadow = false; scene.add(m); }
    if (halos.length) { // light is screened on, so it warms what is there and never burns out to white
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [t, v] of [[0, 255], [.2, 170], [.45, 74], [.72, 20], [1, 0]]) gr.addColorStop(t, `rgb(${v},${v},${v})`); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.NoColorSpace;
      for (const [p, h, r, co, a] of halos) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: C(co).multiplyScalar(a * (snow ? .75 : 1)), transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, depthTest: false })); s.position.set(p[0], ground(...p) + h * big, -p[1]); s.scale.set(r * 2 * big, r * 2 * big, 1); scene.add(s); } }
  },
};
