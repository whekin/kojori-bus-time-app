// Slims the raw map extract to what the scene needs, in local metres (x east, y north).
import { readdir } from 'node:fs/promises';
import { ORIGIN } from './extent.js';

const m = (p: any) => [+((p.lon - ORIGIN.lon) * ORIGIN.mPerLon).toFixed(1), +((p.lat - ORIGIN.lat) * ORIGIN.mPerLat).toFixed(1)];
const area: any[] = [], line: any[] = [], build: any[] = [], node: any[] = [];
const keep = ['natural','landuse','leisure','highway','waterway','building','building:levels','height','roof:shape','roof:colour','building:colour','historic','amenity','tourism','man_made','railway','bridge','tunnel','leaf_type','name:en','name','surface','intermittent','barrier','layer','attraction','service','religion','denomination','aeroway','station','place','name:ru'];
/** Rounding can put neighbouring points on one spot; a side without length has no direction. */
const path = (geometry: any[]) => geometry.filter(Boolean).map(m).filter((p, i, all) => !i || p[0] !== all[i - 1]![0] || p[1] !== all[i - 1]![1]);
const tags = (t: any) => Object.fromEntries(keep.filter(k => t[k]).map(k => [k, t[k]]));
function rings(ways: any[]) {
  const parts = ways.map(w => path(w.geometry)); const out: any[] = [];
  const eq = (a: any, b: any) => a[0] === b[0] && a[1] === b[1];
  while (parts.length) {
    let r = parts.shift()!; let grown = true;
    while (!eq(r[0], r.at(-1)) && grown) {
      grown = false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (eq(p[0], r.at(-1))) r = r.concat(p.slice(1)); else if (eq(p.at(-1), r.at(-1))) r = r.concat(p.slice(0, -1).reverse()); else continue;
        parts.splice(i, 1); grown = true; break;
      }
    }
    if (r.length > 3) out.push(r);
  }
  return out;
}
// Whatever crosses the border between two pieces of the download is in both.
const seen = new Set<string>();
for (const piece of (await readdir('data/osm')).sort()) for (const e of (await Bun.file(`data/osm/${piece}`).json()).elements) {
  if (seen.has(`${e.type}${e.id}`)) continue;
  seen.add(`${e.type}${e.id}`);
  const t = e.tags ?? {};
  if (e.type === 'node') { if (Object.keys(tags(t)).length) node.push({ id: e.id, p: m(e), t: tags(t) }); continue; }
  let rs: any[] = [], holes: any[] = [];
  if (e.type === 'way') { if (!e.geometry) continue; rs = [path(e.geometry)].filter(r => r.length > 1); }
  else { const mem = (e.members ?? []).filter((x: any) => x.type === 'way' && x.geometry); rs = rings(mem.filter((x: any) => x.role !== 'inner')); holes = rings(mem.filter((x: any) => x.role === 'inner')); }
  if (!rs.length) continue;
  const closed = rs[0].length > 3 && rs[0][0][0] === rs[0].at(-1)[0] && rs[0][0][1] === rs[0].at(-1)[1];
  const o = { id: e.id, r: rs, h: holes, t: tags(t) };
  if (t.building) { if (closed) build.push(o); }
  else if (t.highway || t.railway || t.aerialway || (t.aeroway && !closed) || (t.waterway && !closed) || t.barrier || t.natural === 'tree_row' || t.natural === 'cliff') line.push(o);
  else if (closed || e.type === 'relation') area.push(o);
}
await Bun.write('data/scene.json', JSON.stringify({ area, line, build, node }));
const routes = JSON.parse(await Bun.file('data/routes.json').text());
const R: any = {};
for (const k in routes) R[k] = { line: routes[k].line.map(([lat, lon]: any) => m({ lat, lon })), stops: routes[k].stops.map((s: any) => ({ id: s.id, n: s.n, p: m(s) })) };
await Bun.write('data/route-m.json', JSON.stringify(R));
console.log(area.length, line.length, build.length, node.length, Bun.file('data/scene.json').size);
const c: any = {}; for (const n of node) for (const k of ['natural']) if (n.t[k]) c[n.t[k]] = (c[n.t[k]] ?? 0) + 1; console.log(c);
console.log('levels', build.filter(b => b.t['building:levels'] || b.t.height).length);
