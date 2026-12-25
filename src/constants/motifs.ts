import type { AppThemeId } from './palettes';

/** A quiet drawing of its own for every theme. It repeats sideways, so it fits any width. */
export type Motif = {
  width: number;
  height: number;
  /** Outlines, drawn `strokeWidth` thick with round ends. */
  lines?: string;
  strokeWidth?: number;
  shapes?: string;
  /** Filled one over another, so that they grow denser towards the last. */
  layers?: string[];
  /** How strongly it is drawn, from 0 to 1. */
  strength: number;
};

const one = (value: number) => Math.round(value * 10) / 10;
const TURN = Math.PI * 2;

/** A line from side to side that meets itself in the next tile. */
function swell(width: number, y: number, waves: [count: number, height: number, shift: number][]) {
  const steps = 30;
  return `M${Array.from({ length: steps + 1 }, (_, i) => {
    const lift = waves.reduce((sum, [count, height, shift]) => sum + height * Math.sin(TURN * (count * i / steps + shift)), 0);
    return `${one(width * i / steps)} ${one(y + lift)}`;
  }).join('L')}`;
}
/** A stroke of water, as on old maps. */
const ripple = (x: number, y: number) => `M${x} ${y}q5 -6 10 0t10 0t10 0`;
const disc = (x: number, y: number, r: number) => `M${one(x - r)} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const star = (x: number, y: number, r: number) => {
  const waist = one(r * 0.2);
  const far = one(r - waist);
  return `M${x} ${y - r}l${waist} ${far}l${far} ${waist}l${-far} ${waist}l${-waist} ${far}l${-waist} ${-far}l${-far} ${-waist}l${far} ${-waist}z`;
};
/** A fir in three tiers with its foot at x, y. */
const fir = (x: number, y: number, s: number) => {
  const at = (dx: number, dy: number) => `${one(x + dx * s)} ${one(y - dy * s)}`;
  return `M${at(0, 30)}L${at(5, 21)}L${at(3, 21)}L${at(8, 12)}L${at(5, 12)}L${at(10, 3)}L${at(1.5, 3)}L${at(1.5, 0)}L${at(-1.5, 0)}`
    + `L${at(-1.5, 3)}L${at(-10, 3)}L${at(-5, 12)}L${at(-8, 12)}L${at(-3, 21)}L${at(-5, 21)}z`;
};
/** A bunch of grapes hanging from x, y, with a leaf beside its stalk. */
const grapes = (x: number, y: number, side: 1 | -1) => [
  ...[[-7.5, 9], [0, 9], [7.5, 9], [-3.8, 15.5], [3.8, 15.5], [0, 22]].map(([dx, dy]) => disc(x + dx!, y + dy!, 3.3)),
  `M${x} ${y + 4}c${side * 2} -9 ${side * 10} -11 ${side * 15} -8c${side * -1} 7 ${side * -8} 11 ${side * -15} 8z`,
].join('');

export const MOTIFS: Record<AppThemeId, Motif> = {
  // The lines of a slope on a map.
  hillside: {
    width: 240, height: 120, strength: 0.5, strokeWidth: 1.4,
    lines: [6, 20, 33, 45, 58, 73, 90, 108].map((y, i) => swell(240, y, [[1, 7 + i * 0.8, 0.1 + i * 0.02], [2, 4 - i * 0.3, 0.35 + i * 0.03], [3, 1.6, i * 0.05]])).join(''),
  },
  // Hills one behind another in the fog. They go on below, for a place taller than the drawing.
  mist: {
    width: 260, height: 120, strength: 0.75,
    layers: ([[20, [[1, 9, 0.1], [2, 4, 0.4]]], [44, [[1, 10, 0.55], [3, 3, 0.2]]], [68, [[1, 8, 0.85], [2, 5, 0.1]]], [92, [[1, 7, 0.35], [2, 4, 0.7]]]] as const)
      .map(([y, waves]) => `${swell(260, y, waves.map(([count, height, shift]) => [count, height, shift]))}V400H0z`),
  },
  river: {
    width: 132, height: 120, strength: 0.6, strokeWidth: 1.8,
    lines: [[8, 14], [74, 14], [41, 32], [107, 32], [8, 50], [74, 50], [41, 68], [107, 68], [8, 86], [74, 86], [41, 104], [107, 104]].flatMap(([x, y]) => (x! + 30 > 132 ? [ripple(x!, y!), ripple(x! - 132, y!)] : [ripple(x!, y!)])).join(''),
  },
  pines: {
    width: 180, height: 120, strength: 0.5,
    shapes: [fir(20, 38, 1), fir(52, 34, 0.75), fir(92, 42, 1.1), fir(136, 36, 0.85), fir(166, 40, 0.7), fir(38, 78, 0.9), fir(72, 84, 1.05), fir(118, 80, 0.8), fir(152, 86, 1.05), fir(16, 116, 0.8), fir(98, 118, 0.85)].join(''),
  },
  saperavi: {
    width: 156, height: 120, strength: 0.5,
    shapes: [grapes(28, 10, 1), grapes(106, 14, -1), grapes(66, 48, -1), grapes(140, 52, 1), grapes(26, 84, 1), grapes(104, 88, -1)].join(''),
  },
  // The night over the hills, far from the lights of the city.
  coal: {
    width: 200, height: 120, strength: 0.95,
    shapes: [star(26, 22, 7), star(118, 14, 5), star(172, 40, 8), star(72, 52, 5), star(138, 78, 6), star(30, 90, 6), star(92, 102, 4.5),
      ...([[60, 12], [88, 32], [146, 24], [14, 54], [46, 70], [108, 56], [188, 74], [66, 86], [168, 104], [120, 108], [8, 112]] as const).map(([x, y]) => disc(x, y, 1.4))].join(''),
  },
};
