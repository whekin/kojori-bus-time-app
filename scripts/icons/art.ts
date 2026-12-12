/**
 * The Gzaap mark: the bus coming down from Azeula, the broken keep above Kojori.
 * Drawn on Android's 108-unit adaptive canvas, of which launchers show the middle 72.
 * Everything else (icons, splash, the mark inside the app) is made from this by generate.ts.
 */
export type Role = 'sky' | 'sun' | 'far' | 'rock' | 'shade' | 'lichen' | 'moss' | 'cross' | 'keep' | 'keepSide'
  | 'tree' | 'land' | 'road' | 'bus' | 'busDark' | 'wheel' | 'glass' | 'shine' | 'light' | 'sign';
export type Shape = {
  d: string;
  role: Role;
  /** Android moves the front over the back when an icon is dragged. */
  part: 'back' | 'front';
  at?: readonly [x: number, y: number, scale: number];
  /** How strongly the one-colour mark (Android themed icons) shows the shape; without it the shape is a hole. */
  ink?: number;
  /** Only cuts the one-colour mark, where no colour keeps two shapes apart. */
  inkOnly?: true;
};

export const LOOKS: Record<'day' | 'night' | 'tinted', Record<Role, string>> = {
  day: {
    sky: '#A9DDE4', sun: '#FFEBB8', far: '#7DB88A', rock: '#CDBBA0', shade: '#A48D78', lichen: '#E08A45', moss: '#5FA368', cross: '#6B4A36',
    keep: '#F2AC70', keepSide: '#C9663B', tree: '#2A8A5C', land: '#14694F', road: '#FFE4B0',
    bus: '#EE5230', busDark: '#B93A1E', wheel: '#4A2219', glass: '#C4ECEE', shine: '#E6F8F7', light: '#FFF6E2', sign: '#FFC45C',
  },
  night: {
    sky: '#343B72', sun: '#F6EAD9', far: '#474A86', rock: '#8A7FAE', shade: '#645A90', lichen: '#B7627F', moss: '#4B5F91', cross: '#F6EAD9',
    keep: '#FFB777', keepSide: '#B7627F', tree: '#27315E', land: '#171D3B', road: '#FFCF7D',
    bus: '#FF7A56', busDark: '#C24F36', wheel: '#0D1124', glass: '#FFE3A8', shine: '#FFF1CF', light: '#FFFBEF', sign: '#FFCF7D',
  },
  /** Greys for iOS, which lays the rider's colour over them: the lighter, the stronger. */
  tinted: {
    sky: '#000000', sun: '#8A8A8A', far: '#3C3C3C', rock: '#D2D2D2', shade: '#A6A6A6', lichen: '#B8B8B8', moss: '#BDBDBD', cross: '#E6E6E6',
    keep: '#F2F2F2', keepSide: '#B4B4B4', tree: '#686868', land: '#545454', road: '#1C1C1C',
    bus: '#FFFFFF', busDark: '#C8C8C8', wheel: '#8C8C8C', glass: '#2A2A2A', shine: '#3A3A3A', light: '#2A2A2A', sign: '#2A2A2A',
  },
};

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z`;
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

/** Azeula as it stands, 100 x 60: the sheer rock with its cross, the saddle, the keep, the slope. */
const AZEULA = [25.5, 25, 0.585] as const;
/** The bus from the front, about 25 x 24 around its middle. */
const BUS = [58, 74.6, 1.06] as const;

const WOOD: [number, number, number][] = [[6, 66.5, 9], [15, 63.5, 7.5], [23.5, 60.3, 5.8], [30.5, 58.8, 4.4], [46, 57.6, 3], [51, 57.9, 2.4], [78, 59.3, 4.6], [85, 60.5, 6], [94, 63.5, 8], [104, 68, 9]];

export const MARK: Shape[] = [
  { part: 'back', role: 'sky', d: 'M0 0H108V108H0Z' },
  { part: 'back', role: 'sun', d: circle(77, 34.5, 5.8) },
  { part: 'back', role: 'far', ink: .3, d: 'M0 108V58C12 51 22 52 32 57C50 65 70 55 82 49C92 44 100 45 108 48V108Z' },
  { part: 'front', role: 'cross', ink: 1, at: AZEULA, d: 'M23.4 11V3.4H20.8V1H23.4V-2.4H25.8V1H28.4V3.4H25.8V11Z' },
  { part: 'front', role: 'keep', ink: 1, at: AZEULA, d: 'M48 34L50 4L53 2.2L55.2 4.6L58 2.6L61.6 1L63 19L62.2 34Z' },
  { part: 'front', role: 'keepSide', ink: 1, at: AZEULA, d: 'M58 2.6L61.6 1L63 19L62.2 34H57.4Z' },
  { part: 'front', role: 'rock', ink: 1, at: AZEULA, d: 'M0 60L3 42L9.5 23L11 15.5L16.5 10L25.5 8.5L33.5 11L38 17L46 18.5L50 17L62 31L70 29.5L79 40L100 48L140 57V70H0Z' },
  { part: 'front', role: 'shade', ink: 1, at: AZEULA, d: 'M0 60L3 42L9.5 23L11 15.5L16.5 10L19 24L15.5 38L20 60ZM38 17L46 18.5L50 17L49 33L42.5 45L44 60H32L35 40Z' },
  { part: 'front', role: 'lichen', ink: 1, at: AZEULA, d: 'M3 42L8 27L11 36L9 52L2 51Z' },
  { part: 'front', role: 'moss', ink: 1, at: AZEULA, d: 'M11 15.5L16.5 10L25.5 8.5L33.5 11L38 17L46 18.5L50 17L50.6 21.5L44 24L38 21.5L33.5 26L29 17.5L22 14.5L17 19ZM62 31L70 29.5L79 40L100 48L140 57V70H92L76 49L66 41ZM19 60L24 47L30 42L34 50L33 60Z' },
  { part: 'front', role: 'tree', ink: .6, d: WOOD.map(([x, y, r]) => circle(x, y, r)).join('') },
  { part: 'front', role: 'land', ink: .6, d: 'M0 108V69.5C14 60.5 28 56.8 44 57.2C64 57.7 84 59.5 108 71.5V108Z' },
  { part: 'front', role: 'road', d: 'M27 110C30 97 41 86 37 77C35 72.8 30.8 71.8 31 67.6C31.3 60.6 65.5 63.2 67.5 58L71.6 58.4C70.2 66.6 42.3 63.6 41.9 66.9C41.7 69.8 60 69.5 69.5 77.5C79 85.5 84 98 85 110Z' },
  { part: 'front', role: 'road', inkOnly: true, d: box(40.5, 64.2, 12, 6, 2) },
  { part: 'front', role: 'road', inkOnly: true, at: BUS, d: box(-11.6, -13.6, 23.2, 24.4, 5.6) },
  { part: 'front', role: 'wheel', ink: 1, at: BUS, d: box(-8.8, 5, 4, 6.4, 1.3) + box(4.8, 5, 4, 6.4, 1.3) },
  { part: 'front', role: 'busDark', ink: 1, at: BUS, d: box(-12.7, -5.6, 2, 6, 1) + box(10.7, -5.6, 2, 6, 1) },
  { part: 'front', role: 'bus', ink: 1, at: BUS, d: 'M-5.8 -12H5.8A4.2 4.2 0 0 1 10 -7.8V6.8A2.2 2.2 0 0 1 7.8 9H-7.8A2.2 2.2 0 0 1 -10 6.8V-7.8A4.2 4.2 0 0 1 -5.8 -12Z' },
  { part: 'front', role: 'sign', at: BUS, d: box(-5, -10.3, 10, 2, 1) },
  { part: 'front', role: 'glass', at: BUS, d: box(-7.9, -6.8, 15.8, 8.4, 1.7) },
  { part: 'front', role: 'shine', at: BUS, d: 'M1.5 -6.8H5L.600 1.6H-2.9Z' },
  { part: 'front', role: 'light', at: BUS, d: circle(-6.3, 5.2, 1.65) + circle(6.3, 5.2, 1.65) },
  { part: 'front', role: 'busDark', at: BUS, d: box(-3.2, 4.5, 6.4, 1.5, .75) },
];
