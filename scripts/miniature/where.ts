// Picture coordinates of map points: bun where.ts x,y x,y …
import { stage } from './stage';
const s = await stage(), w: any = await s.call('world');
for (const a of Bun.argv.slice(2)) {
  const [x, y] = a.split(',').map(Number), [h]: any = await s.call('heights', x, y, 1, 1, 1);
  console.log(a, '→', x, Math.round(-(y * Math.sin(w.PITCH) + (h - w.BASE) * w.LIFT * Math.cos(w.PITCH))), 'height', h);
}
await s.close(); process.exit(0);
