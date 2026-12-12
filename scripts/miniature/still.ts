// Pictures to judge the artwork: bun still.ts name:look:x:v:width[:px per m][:aspect] …   → out/<name>.png
import { stage } from './stage';
const s = await stage();
for (const spec of Bun.argv.slice(2)) {
  const [name, look, x, v, w, px = '1', aspect = '1.6'] = spec.split(':'), hw = +w / 2, hh = hw / +aspect;
  const r = await s.shot({ x0: +x - hw, x1: +x + hw, v0: +v - hh, v1: +v + hh }, look, +px);
  await Bun.write(`out/${name}.png`, r.full); console.log(name, r.ms, 'ms', r.tris, 'triangles', r.trees, 'trees');
}
await s.close(); process.exit(0);
